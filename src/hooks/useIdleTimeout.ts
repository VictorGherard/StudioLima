import { useEffect, useRef, useState } from 'react';

interface UseIdleTimeoutOptions {
  enabled: boolean;
  timeoutMinutes: number;
  warningSeconds?: number;
  onTimeout: () => void;
}

export function useIdleTimeout({
  enabled,
  timeoutMinutes,
  warningSeconds = 60,
  onTimeout,
}: UseIdleTimeoutOptions) {
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const timedOutRef = useRef<boolean>(false);

  useEffect(() => {
    if (!enabled) {
      setSecondsRemaining(null);
      timedOutRef.current = false;
      return;
    }

    lastActivityRef.current = Date.now();
    timedOutRef.current = false;

    const handleActivity = () => {
      lastActivityRef.current = Date.now();
      setSecondsRemaining(null);
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
    ];

    for (const ev of events) {
      window.addEventListener(ev, handleActivity, { passive: true });
    }

    const totalMs = Math.max(1, timeoutMinutes) * 60 * 1000;
    const warningMs = warningSeconds * 1000;

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = totalMs - elapsed;

      if (remaining <= 0) {
        if (!timedOutRef.current) {
          timedOutRef.current = true;
          setSecondsRemaining(0);
          onTimeout();
        }
      } else if (remaining <= warningMs) {
        setSecondsRemaining(Math.ceil(remaining / 1000));
      } else {
        setSecondsRemaining(null);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      for (const ev of events) {
        window.removeEventListener(ev, handleActivity);
      }
    };
  }, [enabled, timeoutMinutes, warningSeconds, onTimeout]);

  return {
    secondsRemaining,
    resetActivity: () => {
      lastActivityRef.current = Date.now();
      setSecondsRemaining(null);
    },
  };
}
