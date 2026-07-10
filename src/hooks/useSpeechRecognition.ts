import { useEffect, useRef, useState } from 'react';

/**
 * Thin wrapper around the (non-standard) Web Speech API, shared by the
 * deterministic voice control (Phase 3) and the agentic voice control
 * (Phase 3B) — both need "capture one utterance, hand back the transcript,"
 * they just do different things with the result afterward.
 */

// The spec only gives a short machine code (ev.error) — translate the
// common ones into something the operator can actually act on mid-demo,
// since "not-allowed" (mic permission blocked) firing near-instantly is
// easy to mistake for "speech recognition is just broken."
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

export function useSpeechRecognition(onResult: (transcript: string) => void, onError?: (message: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    setSupported(!!Ctor);
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (ev) => {
      const transcript = ev.results[ev.results.length - 1][0].transcript;
      onResultRef.current(transcript);
    };
    recognition.onerror = (ev) => {
      onErrorRef.current?.(describeSpeechError(ev.error));
      setListening(false);
    };
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;

    return () => {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    };
  }, []);

  const toggleListening = () => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    if (listening) {
      recognition.stop();
      setListening(false);
    } else {
      try {
        recognition.start();
        setListening(true);
      } catch {
        // start() throws InvalidStateError if a recognition session is
        // already active (e.g. React StrictMode's dev double-invoke) —
        // safe to ignore, the existing session's handlers still fire.
      }
    }
  };

  return { supported, listening, toggleListening };
}
