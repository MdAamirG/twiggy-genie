"use client";

import { Mic, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { canListen, canSpeak, hush, listen, speak, SPOKEN, type Spoken } from "@/lib/speech";

const LANGUAGE_KEY = "genie-voice-language";
const ALOUD_KEY = "genie-read-aloud";

type Voice = { disabled: boolean; onWords: (words: string) => void; onSay: (words: string) => void; onProblem: (problem: string | undefined) => void };

/** Known only in the browser, so the page starts without voice and gets it once it runs. */
const useSupport = (check: () => boolean) => {
  const [supported, setSupported] = useState(false);
  useEffect(() => setSupported(check()), [check]);
  return supported;
};

/** Says a message instead of typing it. What was heard is sent like typed text, so a spoken yes is held to the same rules (D86, D119). */
export function MicButton({ disabled, onWords, onSay, onProblem }: Voice) {
  const supported = useSupport(canListen);
  const [listening, setListening] = useState(false);
  const current = useRef<ReturnType<typeof listen>>(undefined);
  useEffect(() => () => current.current?.abort(), []);
  // A tapped suggestion or a typed message went first. What is heard now would be sent into the turn it began.
  useEffect(() => {
    if (disabled) current.current?.abort();
  }, [disabled]);
  if (!supported) return null;

  function start() {
    hush(); // or it would hear Genie
    onProblem(undefined);
    onWords("");
    const end = () => {
      current.current = undefined;
      setListening(false);
    };
    try {
      current.current = listen(spokenLanguage(), {
        heard: onWords,
        done: (words) => {
          end();
          onSay(words);
        },
        failed: (problem) => {
          end();
          if (problem) onProblem(problem);
        },
      });
      setListening(true);
    } catch {
      end();
      onProblem("Voice isn’t working right now. You can type instead.");
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={listening ? "default" : "ghost"}
        size="icon"
        className="rounded-full"
        aria-label={listening ? "Stop listening" : "Speak to Genie"}
        aria-pressed={listening}
        disabled={disabled && !listening}
        focusableWhenDisabled
        onClick={() => (listening ? current.current?.stop() : start())}
      >
        {listening ? <Waveform /> : <Mic aria-hidden="true" />}
      </Button>
      <span role="status" className="sr-only">
        {listening && "Listening"}
      </span>
    </>
  );
}

/** Bars that move while the microphone is open. A picture of listening, not of how loud it is. */
const Waveform = () => (
  <span aria-hidden="true" className="flex h-5 items-center gap-0.5">
    {[0.5, 0.9, 0.65, 1, 0.55].map((height, index) => (
      <span key={index} style={{ height: `${height * 100}%`, animationDelay: `${index * -170}ms` }} className="w-0.5 animate-wave rounded-full bg-current" />
    ))}
  </span>
);

const spokenLanguage = (): Spoken => (localStorage.getItem(LANGUAGE_KEY) === "hi-IN" ? "hi-IN" : "en-IN");

/** Which language the microphone expects, and whether Genie's replies are read out. Each is left out where the browser can't do it. */
export function VoiceOptions({ aloud, onAloud }: { aloud: boolean; onAloud: (aloud: boolean) => void }) {
  const hears = useSupport(canListen);
  const speaks = useSupport(canSpeak);
  const [language, setLanguage] = useState<Spoken>("en-IN");
  useEffect(() => setLanguage(spokenLanguage()), []);
  if (!hears && !speaks) return null;
  return (
    <div className="type-small flex shrink-0 items-center max-lg:ml-auto lg:gap-x-1">
      {hears && (
        <label className="flex h-9 items-center gap-1 rounded-sm text-muted-foreground lg:px-2">
          <span className="max-lg:sr-only">I speak</span>
          <select
            className="h-9 cursor-pointer rounded-sm bg-transparent font-semibold text-foreground max-sm:type-caption max-sm:field-sizing-content max-sm:max-w-16 max-sm:appearance-none max-sm:px-1"
            value={language}
            onChange={({ target }) => {
              localStorage.setItem(LANGUAGE_KEY, target.value);
              setLanguage(target.value as Spoken);
            }}
          >
            {Object.entries(SPOKEN).map(([code, name]) => (
              <option key={code} value={code} className="bg-[Canvas] text-[CanvasText]">
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {speaks && (
        <Button type="button" variant="ghost" size="sm" className="px-2 font-medium text-muted-foreground" aria-label={`Read aloud: ${aloud ? "on" : "off"}`} aria-pressed={aloud} onClick={() => onAloud(!aloud)}>
          {aloud ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          <span className="max-lg:hidden">Read aloud: {aloud ? "on" : "off"}</span>
        </Button>
      )}
    </div>
  );
}

/** Reads out each reply that comes in while the page is open and the option is on. `reply` is empty until it is complete. */
export function useReadAloud(streaming: boolean, reply: string) {
  const [aloud, setAloud] = useState(false);
  useEffect(() => {
    setAloud(canSpeak() && localStorage.getItem(ALOUD_KEY) === "on");
    return () => void hush();
  }, []);
  const was = useRef(streaming);
  useEffect(() => {
    if (streaming) hush();
    else if (was.current && aloud && reply) speak(reply);
    was.current = streaming;
  }, [streaming]);
  const change = (on: boolean) => {
    localStorage.setItem(ALOUD_KEY, on ? "on" : "off");
    setAloud(on);
    if (on) speak("Okay, I’ll read my replies aloud."); // Safari only speaks after a tap has made it speak once
    else hush();
  };
  return [aloud, change] as const;
}
