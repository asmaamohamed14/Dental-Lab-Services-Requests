import { useCallback, useRef, useState } from 'react';

/** Bottom-right toast, matching the `.dl-toast` styling from index.css. */
export function useToast() {
  const [msg, setMsg] = useState('');
  const [show, setShow] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string) => {
    setMsg(text);
    setShow(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShow(false), 3000);
  }, []);

  const node = (
    <div
      className={`dl-toast${show ? ' show' : ''}`}
      role="status"
      aria-live="polite"
      aria-hidden={!show}
    >
      <i className="fa-solid fa-check-double" aria-hidden="true" />
      <span>{msg}</span>
    </div>
  );

  return { showToast, toastNode: node };
}
