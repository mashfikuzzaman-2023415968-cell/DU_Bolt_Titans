import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Thin wrapper around the (non-standard) Web Speech API, shared by the
 * deterministic voice control (Phase 3) and the agentic voice control
 * (Phase 3B) — both need "capture speech, hand back transcripts," they
 * just do different things with the result afterward.
 *
 * Continuous + interim results (studied from a teammate's — taeen's —
 * branch): stays listening across multiple utterances instead of stopping
 * after one phrase, with a live partial transcript shown while still
 * speaking. Chrome's continuous mode still auto-stops after a silence
 * timeout even with continuous:true, so onend restarts it automatically —
 * but ONLY when the operator hasn't explicitly stopped listening AND the
 * last event wasn't a real error. That second condition matters: without
 * it, a persistent failure (e.g. no network route to Google's recognition
 * service) turns into an infinite restart-then-fail loop instead of
 * stopping cleanly and reporting once.
 */

function describeSpeechError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access is blocked for this page. Click the padlock/site-info icon in the address bar → Site settings → Microphone → Allow, then reload.';
    case 'no-speech':
      return "Didn't catch any speech — click the mic and start talking right away.";
    case 'audio-capture':
      return 'No microphone found (or it\'s in use by another app/tab).';
    case 'network':
      return 'Speech recognition needs a network connection (Chrome sends audio to Google for recognition) — check connectivity.';
    case 'aborted':
      return 'Listening was interrupted.';
    default:
      return `Speech recognition error: ${code}`;
  }
}

export function useSpeechRecognition(onFinalTranscript: (transcript: string) => void, onError?: (message: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldListenRef = useRef(false);
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    setSupported(!!Ctor);
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const result = ev.results[i];
        const transcript = result[0].transcript;
        if (result.isFinal) {
          onFinalRef.current(transcript);
          setInterimTranscript('');
        } else {
          interim += transcript;
        }
      }
      if (interim) setInterimTranscript(interim);
    };
    recognition.onerror = (ev) => {
      shouldListenRef.current = false; // don't auto-restart into the same failure
      onErrorRef.current?.(describeSpeechError(ev.error));
      setListening(false);
      setInterimTranscript('');
    };
    recognition.onend = () => {
      if (shouldListenRef.current) {
        try {
          recognition.start();
        } catch {
          // a start() can race with an in-flight session; safe to ignore
        }
      } else {
        setListening(false);
      }
    };

    recognitionRef.current = recognition;

    return () => {
      shouldListenRef.current = false;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    };
  }, []);

  const start = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    shouldListenRef.current = true;
    try {
      recognition.start();
      setListening(true);
    } catch {
      // already listening — no-op
    }
  }, []);

  const stop = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    shouldListenRef.current = false;
    recognition.stop();
    setListening(false);
    setInterimTranscript('');
  }, []);

  const toggleListening = useCallback(() => (listening ? stop() : start()), [listening, start, stop]);

  return { supported, listening, interimTranscript, start, stop, toggleListening };
}
