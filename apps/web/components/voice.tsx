"use client";

import { Mic, Square, Volume2, VolumeX } from "lucide-react";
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
        variant={listening ? "highlight" : "outline"}
        className="h-12 w-12 px-0"
        aria-label={listening ? "Stop listening" : "Speak to Genie"}
        aria-pressed={listening}
        disabled={disabled && !listening}
        focusableWhenDisabled
        onClick={() => (listening ? current.current?.stop() : start())}
      >
        {listening ? <Square aria-hidden="true" className="size-5 fill-current" /> : <Mic aria-hidden="true" className="size-5" />}
      </Button>
      <span role="status" className="sr-only">
        {listening && "Listening"}
      </span>
    </>
  );
}

const spokenLanguage = (): Spoken => (localStorage.getItem(LANGUAGE_KEY) === "hi-IN" ? "hi-IN" : "en-IN");

/** Which language the microphone expects, and whether Genie's replies are read out. Each is left out where the browser can't do it. */
export function VoiceOptions({ aloud, onAloud }: { aloud: boolean; onAloud: (aloud: boolean) => void }) {
  const hears = useSupport(canListen);
  const speaks = useSupport(canSpeak);
  const [language, setLanguage] = useState<Spoken>("en-IN");
  useEffect(() => setLanguage(spokenLanguage()), []);
  if (!hears && !speaks) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
      {hears && (
        <label className="flex min-h-11 items-center gap-1.5">
          <span className="text-muted-foreground">I speak</span>
          <select
            className="h-9 cursor-pointer rounded-lg bg-transparent font-medium underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
            value={language}
            onChange={({ target }) => {
              localStorage.setItem(LANGUAGE_KEY, target.value);
              setLanguage(target.value as Spoken);
            }}
          >
            {Object.entries(SPOKEN).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {speaks && (
        <Button type="button" variant="ghost" className="-mr-2 px-2 text-sm" aria-pressed={aloud} onClick={() => onAloud(!aloud)}>
          {aloud ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          Read replies aloud: {aloud ? "on" : "off"}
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
