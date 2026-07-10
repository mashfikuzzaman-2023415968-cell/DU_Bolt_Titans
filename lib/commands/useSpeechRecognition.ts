"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Thin wrapper around the browser's native SpeechRecognition API.
 * No network calls, no LLM — pure speech-to-text capture for Phase 3
 * baseline. (An optional Phase 3B agentic layer would consume the
 * `transcript` this produces, not replace this hook.)
 *
 * Chrome/Edge only in practice — Firefox/Safari support is inconsistent,
 * so this degrades to `supported: false` there. Demo on Chrome.
 */
interface UseSpeechRecognitionOptions {
  onFinalTranscript: (transcript: string) => void;
  lang?: string;
}

export function useSpeechRecognition({ onFinalTranscript, lang = "en-US" }: UseSpeechRecognitionOptions) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const [interimTranscript, setInterimTranscript] = useState("");
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setSupported(false);
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          onFinalTranscript(transcript);
          setInterimTranscript("");
        } else {
          interim += transcript;
        }
      }
      if (interim) setInterimTranscript(interim);
    };

    recognition.onerror = () => setListening(false);

    recognition.onend = () => {
      // continuous mode still auto-stops after silence — restart while toggled on
      if (recognitionRef.current?.__shouldBeListening) {
        recognition.start();
      } else {
        setListening(false);
      }
    };

    recognitionRef.current = recognition;
    return () => {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.stop();
    };
  }, [lang, onFinalTranscript]);

  const start = useCallback(() => {
    if (!recognitionRef.current) return;
    recognitionRef.current.__shouldBeListening = true;
    recognitionRef.current.start();
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    if (!recognitionRef.current) return;
    recognitionRef.current.__shouldBeListening = false;
    recognitionRef.current.stop();
    setListening(false);
    setInterimTranscript("");
  }, []);

  const toggle = useCallback(() => (listening ? stop() : start()), [listening, start, stop]);

  return { listening, supported, interimTranscript, start, stop, toggle };
}
