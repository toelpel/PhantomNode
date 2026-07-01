import { useEffect, useRef, useState } from 'react';
import { ShellEngine, type ShellLine } from '../../engine/ShellEngine';
import { SoundEngine } from '../../engine/SoundEngine';

const TONE_CLASS: Record<string, string> = {
  default: 'text-primary',
  muted: 'text-muted',
  accent: 'text-accent',
  primary: 'text-primary',
  danger: 'text-danger',
  egg: 'text-[#e0a020]',
};

interface Entry {
  prompt?: string;
  lines: ShellLine[];
}

const BANNER: Entry = {
  lines: [
    { text: 'PHANTOM NODE OS v2.0.26', tone: 'muted' },
    { text: '(c) Black Market Systems — unauthorized access only', tone: 'muted' },
    { text: 'gateway acquired: gw-0001 · type `help` to begin', tone: 'accent' },
  ],
};

export function Terminal() {
  const [entries, setEntries] = useState<Entry[]>([BANNER]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [entries]);

  const submit = () => {
    const raw = input;
    const res = ShellEngine.run(raw, { mode: 'gateway' });
    SoundEngine.keyThock?.();
    if (res.clear) {
      setEntries([]);
    } else {
      setEntries((e) => [...e, { prompt: raw, lines: res.lines }]);
    }
    if (raw.trim()) setHistory((h) => [...h, raw]);
    setHistIdx(-1);
    setInput('');
  };

  const complete = () => {
    const { line, suggestions } = ShellEngine.complete(input, { mode: 'gateway' });
    SoundEngine.keyThock?.();
    setInput(line);
    // Ambiguous: echo the candidates like a real shell does on double-Tab.
    if (suggestions.length > 1) {
      setEntries((e) => [
        ...e,
        { prompt: input, lines: [{ text: '  ' + suggestions.join('   '), tone: 'muted' }] },
      ]);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      complete();
    } else if (e.key === 'Enter') {
      submit();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const idx = histIdx === -1 ? history.length - 1 : Math.max(0, histIdx - 1);
      setHistIdx(idx);
      setInput(history[idx] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx === -1) return;
      const idx = histIdx + 1;
      if (idx >= history.length) {
        setHistIdx(-1);
        setInput('');
      } else {
        setHistIdx(idx);
        setInput(history[idx] ?? '');
      }
    }
  };

  return (
    <div
      className="font-mono text-xs h-full flex flex-col cursor-text"
      onClick={() => inputRef.current?.focus()}
    >
      <div ref={scrollRef} className="flex-1 overflow-y-auto leading-relaxed">
        {entries.map((entry, i) => (
          <div key={i} className="mb-0.5">
            {entry.prompt !== undefined && (
              <div>
                <span className="text-accent">phantom@gw-0001</span>
                <span className="text-muted"> :~ $ </span>
                <span className="text-primary">{entry.prompt}</span>
              </div>
            )}
            {entry.lines.map((l, j) => (
              <div key={j} className={TONE_CLASS[l.tone ?? 'default']}>
                {l.text || ' '}
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="flex items-center pt-1 border-t border-border mt-1">
        <span className="text-accent">phantom@gw-0001</span>
        <span className="text-muted"> :~ $ </span>
        <input
          ref={inputRef}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          className="flex-1 bg-transparent outline-none text-primary ml-1 caret-primary"
        />
      </div>
    </div>
  );
}
