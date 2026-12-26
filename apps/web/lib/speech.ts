/** The browser's speech recognition, which TypeScript doesn't know. Safari and Chrome have it under a prefix. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const recognitionOf = () => {
  const { SpeechRecognition, webkitSpeechRecognition } = window as SpeechWindow;
  return SpeechRecognition ?? webkitSpeechRecognition;
};
export const canListen = () => recognitionOf() !== undefined;
export const canSpeak = () => "speechSynthesis" in window;

/** Hindi also understands Hinglish, and writes it in Devanagari, which the API reads as well (D119). */
export const SPOKEN = { "en-IN": "English", "hi-IN": "Hindi, Hinglish" };
export type Spoken = keyof typeof SPOKEN;

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Your browser blocks the microphone for this site. Allow it, or type instead.",
  "service-not-allowed": "Your browser blocks the microphone for this site. Allow it, or type instead.",
  "audio-capture": "No microphone was found. You can type instead.",
  "no-speech": "I didn’t hear anything. Tap the microphone and try again.",
  aborted: "",
};

type Heard = { heard: (words: string) => void; done: (words: string) => void; failed: (problem: string) => void };

/** The microphone, while it is open. */
let open: Recognition | undefined;

/** Listens to one sentence. `heard` gets the words so far, then `done` or `failed` is called, once. */
export function listen(lang: Spoken, { heard, done, failed }: Heard) {
  const recognition = new (recognitionOf()!)();
  recognition.lang = lang;
  recognition.interimResults = true;
  let words = "";
  let complete = false;
  let problem: string | undefined;
  recognition.onresult = ({ results }) => {
    const all = Array.from(results);
    words = all.map((result) => result[0]!.transcript).join("").trim();
    complete = all.every(({ isFinal }) => isFinal);
    heard(words);
  };
  recognition.onerror = ({ error }) => (problem = PROBLEMS[error] ?? "Voice isn’t working right now. You can type instead.");
  recognition.onend = () => {
    open = undefined;
    if (problem === undefined && complete && words) done(words);
    else failed(problem ?? PROBLEMS["no-speech"]!);
  };
  recognition.start();
  open = recognition;
  return recognition;
}

/** Signs that a voice would name or skip. */
const readable = (text: string) =>
  text.replace(/₹ ?([\d,]+)/g, "$1 rupees").replace(/ × /g, " ").replace(/\p{Extended_Pictographic}/gu, "");

/** An Indian voice if the device has one. */
const voice = () => {
  const voices = speechSynthesis.getVoices();
  const from = (lang: string) => voices.find((one) => one.lang.replace("_", "-") === lang);
  return from("en-IN") ?? from("hi-IN");
};

export function speak(text: string) {
  open?.abort(); // or it would hear this and send it
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(readable(text));
  const indian = voice();
  if (indian) utterance.voice = indian;
  utterance.lang = indian?.lang ?? "en-IN";
  speechSynthesis.speak(utterance);
}
export const hush = () => canSpeak() && speechSynthesis.cancel();
