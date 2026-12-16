import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";
import * as Speech from "expo-speech";

import { ApiError, apiRequest, hasAuthToken } from "@/lib/api";

// Pronunciation, best source first:
//   1. a clip already downloaded to this phone,
//   2. the shared neural-voice clip on the server, kept on the phone once fetched:
//      signed-in users call POST /tts, which returns the clip, generating it once
//      for everyone (sent back as audio, so there is no second download) if nobody
//      has played the word yet; signed-out users can only fetch an existing clip
//      (GET /tts, no login),
//   3. the phone's own voice, but only a voice actually made for that language.
// The phone's engine silently falls back to an English voice when it has none for
// the language, which reads as Spanish spoken with an English accent, so when no
// real voice exists we say "no audio" instead of playing a wrong accent.

export type SpeakResult = "played" | "unavailable" | "busy" | "limit";

// Maps this app's LANGUAGES list (types.ts) to BCP-47 codes for the
// device's own TTS engine. LANGUAGES is a UI convenience, not a hard
// constraint (the backend accepts any string), so an unmapped language
// just has no device voice and no server clip.
const SPEECH_LANGUAGE_CODES: Record<string, string> = {
  English: "en-US",
  Spanish: "es-ES",
  French: "fr-FR",
  Portuguese: "pt-PT",
};

// Must match the server's limit (core/tts.py MAX_TEXT_CHARS): longer text never has a clip.
const MAX_CLIP_CHARS = 40;

// By default AVSpeechSynthesizer plays through iOS's ambient audio
// session, which silently respects the hardware mute switch — no error,
// it just doesn't make sound. A language app is exactly the kind of thing
// people use with the phone muted around others, so pronunciation needs
// to play regardless. Configuring this once, up front, rather than before
// every speak call — cheap idempotent native call either way, but no
// need to repeat it on every tap.
setAudioModeAsync({ playsInSilentMode: true }).catch(() => {
  // Best-effort — if this fails for some reason, audio still works, it
  // just won't override the mute switch.
});

// Same steps as the server (core/tts.py normalise_text): trim, collapse
// whitespace, Unicode NFC, lowercase, accents kept. A mismatch only costs a
// cache miss, never a wrong clip, because the server decides what a clip is.
function normalise(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

// File name from the text's code points in hex: only [0-9a-f-], so any word is a
// legal name, and different words can never share a file.
function clipFile(language: string, text: string): File {
  const name = Array.from(text)
    .map((character) => character.codePointAt(0)!.toString(16))
    .join("-");
  return new File(Paths.document, "tts", language, `${name}.wav`);
}

let currentPlayer: AudioPlayer | null = null;
let latestRequest = 0;

function stopPlayback() {
  Speech.stop();
  if (currentPlayer) {
    try {
      currentPlayer.pause();
      currentPlayer.remove();
    } catch {
      // already released
    }
    currentPlayer = null;
  }
}

function playFile(file: File) {
  const player = createAudioPlayer(file.uri);
  currentPlayer = player;
  player.addListener("playbackStatusUpdate", (status) => {
    if (status.didJustFinish) {
      try {
        player.remove();
      } catch {
        // already released
      }
      if (currentPlayer === player) currentPlayer = null;
    }
  });
  player.play();
}

type ClipOutcome = { file: File } | { reason: "none" | "busy" | "limit" };

async function fetchClip(language: string, text: string): Promise<ClipOutcome> {
  const file = clipFile(language, text);
  if (file.exists) return { file };
  if (Array.from(text).length > MAX_CLIP_CHARS || !SPEECH_LANGUAGE_CODES[language]) return { reason: "none" };

  // Signed in: one request does it all. POST /tts hands back the clip's URL when
  // someone has already played the word, or makes it and sends the audio itself,
  // so a new word needs no second lookup and no download. Signed out: only look
  // for an existing clip (GET /tts needs no login).
  let clip: { url: string; audio?: string };
  try {
    if (hasAuthToken()) {
      clip = await apiRequest<{ url: string; audio?: string }>("/tts", { method: "POST", body: { language, text, return_audio: true } });
    } else {
      const query = `?language=${encodeURIComponent(language)}&text=${encodeURIComponent(text)}`;
      clip = await apiRequest<{ url: string }>(`/tts${query}`);
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return { reason: "limit" };
    if (error instanceof ApiError && error.status === 503) return { reason: "busy" };
    return { reason: "none" }; // no clip yet for a signed-out user, offline, or a server error
  }

  try {
    new Directory(Paths.document, "tts", language).create({ intermediates: true, idempotent: true });
    if (clip.audio) {
      await file.write(clip.audio, { encoding: "base64" });
    } else {
      await File.downloadFileAsync(clip.url, file);
    }
    return { file };
  } catch {
    try {
      if (file.exists) file.delete(); // don't keep a half-downloaded clip
    } catch {
      // nothing to clean up
    }
    return { reason: "none" };
  }
}

// The phone's best voice for the language, or null if it has none made for it.
// Prefers the exact region (es-ES over es-MX) and the higher-quality voices.
// Anything it can't positively identify as the right language is rejected.
async function pickDeviceVoice(language: string): Promise<string | null> {
  const code = SPEECH_LANGUAGE_CODES[language];
  if (!code) return null;
  try {
    const primary = code.split("-")[0].toLowerCase();
    let best: { identifier: string; score: number } | null = null;
    for (const voice of await Speech.getAvailableVoicesAsync()) {
      const voiceLanguage = voice.language.replace("_", "-").toLowerCase();
      if (voiceLanguage.split("-")[0] !== primary) continue;
      const score =
        (voiceLanguage === code.toLowerCase() ? 10 : 0) + (voice.quality === Speech.VoiceQuality.Enhanced ? 5 : 0);
      if (!best || score > best.score) best = { identifier: voice.identifier, score };
    }
    return best ? best.identifier : null;
  } catch {
    return null;
  }
}

// Stops anything already playing before starting the next one — otherwise
// rapidly tapping several speaker icons queues them up instead of
// replacing, which reads as broken rather than just slow. If the user taps
// another word while this one is still downloading, this one is dropped.
export async function speakWord(text: string, language: string): Promise<SpeakResult> {
  const clean = normalise(text);
  if (!clean) return "played";
  const request = ++latestRequest;
  stopPlayback();

  const outcome = await fetchClip(language, clean);
  if (request !== latestRequest) return "played"; // superseded by a newer tap
  if ("file" in outcome) {
    playFile(outcome.file);
    return "played";
  }

  const voice = await pickDeviceVoice(language);
  if (request !== latestRequest) return "played";
  if (voice) {
    Speech.speak(text, {
      language: SPEECH_LANGUAGE_CODES[language],
      voice,
      // Makes the synthesizer share the app's own audio session (the one
      // configured above with playsInSilentMode) instead of managing its own
      // private session, which is what let the mute switch silence it.
      useApplicationAudioSession: true,
    });
    return "played";
  }
  return outcome.reason === "none" ? "unavailable" : outcome.reason;
}
