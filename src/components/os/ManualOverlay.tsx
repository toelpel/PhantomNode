import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * The Field Manual — dressed as a `less(1)` view of `/docs/handbook.txt`.
 *
 * The first pass was a docs-site with "// NOTE" boxes and H1/H2/H3. It fit no
 * other surface in the game. Everything the player reads elsewhere is either a
 * shell response, a mail, an IRC line or a status readout — so the manual has
 * been reframed to sit in that grammar. Diegetic: this file lives on the
 * gateway, written by ECHO_3 and edited by the previous owner. The overlay is
 * the pretty-printed view of it.
 *
 * Not a windowed app — sits above every screen (menu/boot/playing) so the same
 * entry works before, during and after a run. Esc closes; the chrome is
 * pointer-transparent outside the panel (§8a.18) except for the close button.
 */
interface Section {
  slug: string;
  /** Filename in the rail's `ls -1` listing. Should read as a real path. */
  file: string;
  /** Uppercase caption on the section header line. Shown after the § number. */
  title: string;
  /** Approximate byte size for the rail column — atmosphere, not real. */
  size: string;
  /** One-line hook rendered under the file in the rail. */
  hook: string;
  render: () => ReactElement;
}

/** ── Terminal-flavoured presenters ─────────────────────────────────────── */

/**
 * A section masthead framed as a shell heredoc header. The `-rw-r--r--` line
 * is a nod, not real data — it stays fixed across sections because the fiction
 * is that one person edited the whole file.
 */
function FileHead({
  index,
  section,
}: {
  index: number;
  section: Section;
}) {
  const num = index.toString().padStart(2, '0');
  return (
    <div className="mb-5 select-none">
      <div className="type-micro text-primary-dim tracking-wider mb-1">
        <span className="text-primary">§ {num}</span>{' '}
        <span className="text-muted">·</span>{' '}
        <span className="text-accent">{section.file}</span>{' '}
        <span className="text-muted">·</span>{' '}
        <span className="text-muted">{section.size}</span>
      </div>
      <div className="font-display text-primary text-[22px] font-semibold tracking-[0.18em] uppercase leading-tight">
        {section.title}
      </div>
      <div
        className="mt-2 mb-1 h-px w-full"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to right, rgb(var(--color-border)) 0 6px, transparent 6px 10px)',
        }}
      />
    </div>
  );
}

function Lede({ children }: { children: React.ReactNode }) {
  return (
    <p className="type-body text-text leading-relaxed mb-5 max-w-[68ch]">
      {children}
    </p>
  );
}

/**
 * Sub-heading. Reads as a comment header in a config file: `# what happens
 * next`. Slightly denser than a docs H3, always primary-dim so a scan down the
 * page catches on them without them shouting.
 */
function Sub({ children }: { children: React.ReactNode }) {
  return (
    <div className="type-micro text-primary tracking-[0.22em] uppercase mt-6 mb-2 flex items-baseline gap-2">
      <span className="text-primary-dim">#</span>
      <span>{children}</span>
    </div>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="type-body text-text leading-relaxed mb-3 max-w-[68ch]">
      {children}
    </p>
  );
}

function Term({ children }: { children: React.ReactNode }) {
  return <span className="text-primary">{children}</span>;
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="type-micro text-accent tracking-widest border border-accent/30 bg-accent/5 px-1.5 py-0.5 mx-0.5">
      {children}
    </kbd>
  );
}

/**
 * A one-line log-style callout. Replaces the old boxed "// NOTE …" cards —
 * denser, no fill, a coloured left rail carries the tone. Reads like a line in
 * a running log rather than a docs pull-quote.
 */
function Log({
  tone = 'note',
  children,
}: {
  tone?: 'note' | 'warn' | 'tip';
  children: React.ReactNode;
}) {
  const railTone = {
    note: 'border-primary-dim',
    warn: 'border-danger',
    tip: 'border-accent',
  } as const;
  // Middle-dot separator, not a colon: an earlier version used a colon plus
  // punctuation and Tailwind's JIT scanner treated the whole tag as an
  // arbitrary value class, emitting a bogus CSS rule that lightningcss then
  // refused to minify. Keep the punctuation, drop the colon.
  const tag = {
    note: <span className="text-primary-dim">[note]</span>,
    warn: <span className="text-danger">[warn·!]</span>,
    tip: <span className="text-accent">[tip·›]</span>,
  } as const;
  return (
    <div
      className={`flex gap-2 border-l-2 ${railTone[tone]} pl-3 py-1 my-3 max-w-[68ch]`}
    >
      <span className="type-micro shrink-0 mt-[3px] tracking-wider select-none">
        {tag[tone]}
      </span>
      <span className="type-body text-text leading-relaxed">{children}</span>
    </div>
  );
}

/**
 * A `key : value` row. Aligned mono column so a stack of them reads as a
 * config listing. The key uses accent (data-column colour), value stays body.
 */
function Row({
  k,
  v,
}: {
  k: React.ReactNode;
  v: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-3 mb-1">
      <span className="min-w-[136px] shrink-0 type-micro text-accent tracking-widest tabular-nums">
        {k}
      </span>
      <span className="type-micro text-muted select-none">:</span>
      <span className="type-body text-text leading-snug">{v}</span>
    </div>
  );
}

/**
 * A bulleted item that reads like a shell prompt continuation. Ditches the
 * bland `- item` list for a `›` cursor and slightly tighter spacing.
 */
function Bul({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 mb-1 max-w-[68ch]">
      <span className="text-primary-dim shrink-0 select-none">›</span>
      <span className="type-body text-text leading-relaxed">{children}</span>
    </div>
  );
}

/**
 * Preformatted output block — ASCII diagrams, transcript. Frames the block in
 * a hairline border with a `─ output ────` cap so it reads as terminal echo
 * rather than a docs code block.
 */
function Out({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-4 max-w-[68ch]">
      <div className="type-micro text-primary-dim tracking-[0.2em] flex items-center gap-2 mb-0.5">
        <span>{'─'}</span>
        <span>output</span>
        <span
          className="flex-1 h-px"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to right, rgb(var(--color-border)) 0 4px, transparent 4px 8px)',
          }}
        />
      </div>
      <pre className="type-micro text-primary leading-snug whitespace-pre overflow-x-auto border border-border border-t-0 bg-background p-3">
        {children}
      </pre>
    </div>
  );
}

/**
 * A screenshot presented as a captured frame. Filename cap on top, hairline
 * border, no big card — matches the way the shell shows a `.png` returning
 * from a command rather than a docs image.
 */
function Shot({
  src,
  caption,
  file,
}: {
  src: string;
  /** Descriptive line under the frame. */
  caption?: string;
  /** Filename shown in the cap. Defaults to the last path segment of src. */
  file?: string;
}) {
  const shown = file ?? src.split('/').pop() ?? src;
  return (
    <figure className="my-5 max-w-[720px]">
      <div className="type-micro text-primary-dim tracking-[0.18em] flex items-center gap-2 mb-0.5">
        <span className="text-primary">▸</span>
        <span className="text-accent">screenshot://{shown}</span>
        <span
          className="flex-1 h-px"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to right, rgb(var(--color-border)) 0 4px, transparent 4px 8px)',
          }}
        />
        <span className="text-muted">1600×900</span>
      </div>
      <div className="border border-border border-t-0 bg-background overflow-hidden">
        <img
          src={src}
          alt={caption ?? ''}
          className="block w-full h-auto"
          draggable={false}
        />
      </div>
      {caption && (
        <figcaption className="type-micro text-muted tracking-wide mt-1.5 pl-1">
          <span className="text-primary-dim">;;</span> {caption}
        </figcaption>
      )}
    </figure>
  );
}

/** ── Sections ──────────────────────────────────────────────────────────── */

const SECTIONS: Section[] = [
  {
    slug: 'intro',
    file: '00_readme.txt',
    title: 'the job',
    size: '1.4k',
    hook: 'who wrote this · what for',
    render: () => (
      <>
        <Lede>
          You woke on a stolen off-shore gateway. It boots, and you are the
          operator now. You do not break into the building — you break into a
          machine somewhere else, from this one, over the wire.
        </Lede>

        <Out>{`# this file was left on your gateway.
# written by echo_3. edited by the previous owner. do not exfil.
# read whichever section you need. everything is legible from the UI.`}</Out>

        <Sub>the loop</Sub>
        <Out>{`  pick a contract  →  build a bounce  →  break in
                              ↓
              scrub logs  ←  do the deed  ←  time it`}</Out>
        <P>
          Every job is that shape. The gateway shows you contracts, a map, and
          a bank; the details are how those three combine on the way to a
          payout before the trace closes.
        </P>

        <Sub>rules of the room</Sub>
        <P>
          <Term>Mouse first, keyboard everywhere.</Term> Every action can be
          reached with a pointer. A console exists (<Kbd>Alt</Kbd>+
          <Kbd>7</Kbd>) if you like typing; it is never required.
        </P>
        <P>
          <Term>Time is a resource.</Term> One tick is one in-game minute
          (roughly half a real second at 1×). Every window respects the same
          clock. Speed and pause live in the taskbar.
        </P>
        <P>
          <Term>Nothing is autosaved during a hack.</Term> The world autosaves
          on a slow rhythm; anything mid-breach is on you. Save with{' '}
          <Kbd>⤓</Kbd> in the taskbar, or from the pause menu.
        </P>

        <Log tone="tip">
          A one-page keyboard reference is one keystroke away in-game —{' '}
          <Kbd>?</Kbd> toggles it. This document is the long form; the overlay
          is the quick one.
        </Log>
      </>
    ),
  },

  {
    slug: 'gateway',
    file: '01_the-gateway.txt',
    title: 'the gateway',
    size: '2.1k',
    hook: 'your desktop OS',
    render: () => (
      <>
        <Lede>
          The gateway is a machine you sit at. Everything you can do runs
          inside one of its windows. It reboots when you re-roll an identity;
          the taskbar and the news ticker are the same across every screen.
        </Lede>

        <Shot
          src={`${import.meta.env.BASE_URL}manual/desktop.png`}
          file="cockpit.png"
          caption="boot cockpit · netmap, contracts and mail open on the same clock"
        />

        <Sub>the taskbar</Sub>
        <P>
          Grouped by what you are doing rather than by launch order —{' '}
          <Term>OPS</Term> (targets and traces), <Term>ECON</Term> (things
          worth money), <Term>INTEL</Term> (things worth knowing). Click an
          icon to open its window; click it again to bring it forward or send
          it to sleep. Right-click for a focus / minimize / close menu.
        </P>
        <P>
          At the far right, the status cluster: <Term>HEAT</Term> (attention
          you have drawn), <Term>REP</Term> (which tier of work you get
          offered), credits, and the in-game clock. Numbers pulse when they
          move — up in accent, down in warm.
        </P>

        <Sub>windows</Sub>
        <Bul>
          Drag a title bar to a screen edge to snap — half, quarter, or full
          screen. A ghost preview shows where it will land.
        </Bul>
        <Bul>Double-click a title bar to maximise / restore.</Bul>
        <Bul>Resize from the right and bottom edges as well as the corner.</Bul>
        <Bul>
          <Kbd>Alt</Kbd>+<Kbd>Q</Kbd> cycles open windows. Hold Alt, tap Q;
          release Alt to commit. <Kbd>Alt</Kbd>+<Kbd>1..7</Kbd> jumps straight
          to an app.
        </Bul>

        <Sub>the trace HUD</Sub>
        <P>
          Top-right, always on. Idle it collapses to a one-line{' '}
          <Term>TRACE · IDLE</Term> rail; the moment you arm a route or connect
          it unfolds and starts reading the live climb. The screen edge picks
          up a warm frame past 75% — that is the moment to bail if you have
          not already.
        </P>

        <Sub>the news ticker</Sub>
        <P>
          Top edge. World headlines drift past in grey; anything you personally
          caused flares green. The market reacts to it a few ticks later.
        </P>
      </>
    ),
  },

  {
    slug: 'apps',
    file: '02_apps.txt',
    title: 'the apps',
    size: '1.8k',
    hook: 'what each window is for',
    render: () => (
      <>
        <Lede>
          A short tour of the launchers on the taskbar. Every entry here has a
          tooltip if you forget which is which.
        </Lede>

        <Sub>OPS · targets &amp; traces</Sub>
        <Row k="netmap.exe" v="The world graph. Discover, route, connect." />
        <Row k="contracts.exe" v="Contracts on offer. Filter, negotiate, accept." />
        <Row k="logscrub.exe" v="Your footprints on hosts you have breached." />
        <Row k="investigate.exe" v="Leads you are chasing across contracts." />

        <Sub>ECON · things worth money</Sub>
        <Row k="vault.exe" v="Stolen files, dumps and keys. Sell / deliver / apply." />
        <Row k="darkmarket.exe" v="Software store — the tools your kit runs." />
        <Row k="gateway.exe" v="Hardware you can bolt into the machine." />
        <Row k="market.exe" v="Stock market. Ordinary trades and shorts." />

        <Sub>INTEL · things worth knowing</Sub>
        <Row k="mail.exe" v="Employers, story, unread badge on the taskbar." />
        <Row k="notices.exe" v="Every toast, still readable after it faded." />
        <Row k="intel.exe" v="Dossiers you have assembled by reading records." />
        <Row k="irc.exe" v="Underground channels. Ambient banter, some tips." />
        <Row k="console.exe" v="Power-user shell. Optional. tab-completes." />
        <Row k="tracker.exe" v="The gateway soundtrack. Purely atmosphere." />
        <Row k="trophies.exe" v="Achievements you have earned so far." />

        <Log>
          Each app is a singleton window. Clicking a taskbar icon toggles it —
          open / focus / minimize. The size and position you left it at is
          remembered.
        </Log>
      </>
    ),
  },

  {
    slug: 'contracts',
    file: '03_contracts.txt',
    title: 'contracts',
    size: '2.4k',
    hook: 'work · negotiation · factions',
    render: () => (
      <>
        <Lede>
          The mission board. Employers post work; you accept a job and it moves
          into your active list. Contracts refresh on their own — the board
          never runs dry.
        </Lede>

        <Shot
          src={`${import.meta.env.BASE_URL}manual/contracts.png`}
          file="contracts.png"
          caption="the board · target · payout · deadline · faction badge"
        />

        <Sub>anatomy of a contract</Sub>
        <Bul>
          <Term>Target</Term> — one server on the map. Its security level is
          quoted up front.
        </Bul>
        <Bul>
          <Term>Verb</Term> — what the employer wants done: steal a file,
          delete a record, plant evidence, move money, and others.
        </Bul>
        <Bul>
          <Term>Payout &amp; rep</Term> — credits on completion, plus a small
          reputation bump.
        </Bul>
        <Bul>
          <Term>Deadline</Term> — in ticks. Miss it and the job burns; take it
          fast for a bonus.
        </Bul>
        <Bul>
          <Term>Faction</Term> — a coloured badge. Accepting aligned work
          aligns you.
        </Bul>

        <Sub>negotiate before you accept</Sub>
        <P>
          Reputation buys straighter answers. Before accepting you can ask the
          contact three questions — why the payout is what it is, how well the
          host is defended, who the target actually is. Asking is free. Rookie
          rep gets a hedge; standing gets a straight answer.
        </P>
        <P>
          You can also push on terms — more money, or an up-front slice. A
          contract is locked to one negotiation, so pick your ask.
        </P>

        <Sub>deliverables vs. direct verbs</Sub>
        <P>
          <Term>Direct verbs</Term> resolve inside the hack: you land the
          action, you get paid. <Term>Deliverables</Term> want a specific file
          or record e-mailed back — the deed is only half the job. The employer
          will ask; find and attach the right one in the Vault when replying.
        </P>

        <Log tone="warn">
          A contract flagged <Term>CONTESTED</Term> is one other operators
          want too. Not a guarantee they will race you — a market signal, so
          you can decide before entering the race.
        </Log>
      </>
    ),
  },

  {
    slug: 'netmap',
    file: '04_netmap.txt',
    title: 'netmap',
    size: '2.6k',
    hook: 'the world · routes · cover · wear',
    render: () => (
      <>
        <Lede>
          The world is a graph. Every server is a card; the wires between them
          are the paths a signal can take. Click a card to add it to your
          bounce route; click it again to drop it — the chain closes around the
          gap.
        </Lede>

        <Shot
          src={`${import.meta.env.BASE_URL}manual/netmap.png`}
          file="netmap.png"
          caption="dashed line = live bounce · badges = wear, cover, foothold"
        />

        <Sub>bounce routes</Sub>
        <P>
          A route is an ordered list of hops from your gateway to a target.
          More hops slow the trace. Banks and government nodes slow it hardest
          when routed through — but they cost more to bounce off once
          discovered.
        </P>

        <Sub>wear</Sub>
        <P>
          Reusing the same hop makes the trace faster next time. The node
          starts warm; keep using it and it flips to{' '}
          <Term>◉ WATCHED</Term> with a live multiplier printed on the card
          and in the route summary. Vary your route.
        </P>

        <Sub>cover traffic</Sub>
        <P>
          Other operators drift across the map. A <Term>neutral</Term> agent
          parked on a hop hides your traffic — that hop takes no wear and the
          trace runs slower. A <Term>rival</Term> on a hop does the opposite:
          they tip the house off. Cover is perishable — agents move every few
          ticks — so the opportunity only exists at the moment you build the
          route.
        </P>

        <Sub>footholds</Sub>
        <P>
          Reaching a target's access phase quietly plants a back door. For a
          while, re-connecting to that host skips the front door entirely (no
          proxy, no password). It is telegraphed with{' '}
          <Term>⌂ FOOTHOLD</Term> on the map. It expires with time — and dies
          the moment your logs on that host are noticed. Scrub, and it stays
          warm.
        </P>

        <Log tone="tip">
          Nodes can be dragged. The layout is remembered per save.{' '}
          <Term>[RESET LAYOUT]</Term> returns to the stock arrangement. Ctrl +
          scroll zooms.
        </Log>
      </>
    ),
  },

  {
    slug: 'hack',
    file: '05_the-hack.txt',
    title: 'inside the hack',
    size: '2.9k',
    hook: 'the breach, phase by phase',
    render: () => (
      <>
        <Lede>
          Connecting fills the screen. The trace runs the whole time — visible
          as a bar at the top of the overlay. Every phase has a bail button;
          you can leave any time. Getting caught only happens if the bar fills
          while you are still inside.
        </Lede>

        <Out>{`  connect  →  proxy  →  password  →  ACCESS  →  scrub  →  out`}</Out>

        <Sub>connect</Sub>
        <P>
          Handshake and dial-tone. A few seconds of atmosphere while the route
          settles. Nothing to do here.
        </P>

        <Sub>proxy</Sub>
        <P>
          Layered ciphers. Each layer shows a substitution key and a coded
          challenge. Decode it and click the right symbol in order. Wrong
          click = trace bump + reshuffle. Higher-version proxy software
          pre-decodes a few positions for you.
        </P>

        <Sub>password</Sub>
        <P>
          A cursor sweeps across a bar. Click (or <Kbd>Space</Kbd>) when it is
          over the sweet spot. Miss and the trace spikes. Higher-version
          crackers widen the sweet spot; earned mastery adds a little more.
        </P>

        <Sub>access</Sub>
        <P>
          You are inside. Every host has services on the left rail: files,
          records, logs, sector-specific verbs. Read, download, execute the
          contracted verb. Reading is cheap; downloading and the deed itself
          each add a small trace spike. Take what you came for, then get out.
        </P>
        <P>
          <Term>Objective-gated:</Term> completion only banks when the deed
          actually lands. Bailing keeps the deed if you already did it, but
          leaves an unscrubbed footprint.
        </P>

        <Sub>scrub</Sub>
        <P>
          The exit routine. LogDeleter walks each hop in your bounce, prints
          your traces off it, and drops the connection cleanly. Prioritise the
          most-fingerprinted hop first with <Kbd>D</Kbd>. Or hit{' '}
          <Kbd>Esc</Kbd> and bail — you keep the deed, but you leave a print.
        </P>

        <Log tone="warn">
          Disconnecting is not the same as scrubbing. Bailing (<Kbd>Esc</Kbd>)
          leaves a footprint on the host. Scrubbing walks the route and wipes
          it. Both let you keep what you took. The consequences of unscrubbed
          prints live in the next section.
        </Log>
      </>
    ),
  },

  {
    slug: 'aftermath',
    file: '06_aftermath.txt',
    title: 'aftermath',
    size: '2.3k',
    hook: 'logs · heat · bounties',
    render: () => (
      <>
        <Lede>
          Getting out of a target is not the end of the job. Prints, heat, and
          the market's attention all outlive the connection.
        </Lede>

        <Sub>logs &amp; deferred notice</Sub>
        <P>
          Every host you touch keeps an access log. Scrubbing it during the
          hack costs nothing. Leaving without scrubbing plants a print — it
          sits unnoticed for a while, then a maintainer spots it. Once
          noticed, that host earns you heat, and preloads trace on every
          future breach of it, until you scrub. Open{' '}
          <Term>logscrub.exe</Term> to see everything you are carrying;
          reconnecting to scrub only takes a tick.
        </P>

        <Sub>heat</Sub>
        <P>
          Persistent, decays slowly. Forced disconnects and rejected payloads
          add heat. High heat speeds every trace, and at the top of the scale
          it can burn your best tool. Watch the taskbar readout.
        </P>

        <Sub>bounties</Sub>
        <P>
          A noticed footprint can post a bounty on you — a contract on your
          own gateway, listed on the same board you take work from. You cannot
          accept it, obviously, and the board flags it clearly. Counterplay:
          scrub before an operator picks it up, or falsify the evidence so it
          resolves against a decoy. Or buy it out. Or shake the hunter when
          they arrive.
        </P>

        <Log tone="tip">
          A gateway motion sensor (a hardware axis) puts a{' '}
          <Term>PROX</Term> readout in the taskbar. It reads how close the
          house is to your machine — never changes what happens, only what you
          can see coming.
        </Log>
      </>
    ),
  },

  {
    slug: 'upgrade',
    file: '07_upgrading.txt',
    title: 'upgrading',
    size: '2.8k',
    hook: 'hardware · software',
    render: () => (
      <>
        <Lede>
          Money buys two things: hardware in the gateway, and software you can
          run on it. Both scale exponentially — later tiers are much more
          expensive than earlier ones.
        </Lede>

        <Shot
          src={`${import.meta.env.BASE_URL}manual/hardware.png`}
          file="gateway.png"
          caption="every axis has a role · none of them is decoration"
        />

        <Sub>hardware axes</Sub>
        <Row k="cpu.slots" v="How many tools you can run at once." />
        <Row k="cpu.level" v="Total compute budget for tools that demand it." />
        <Row k="ram" v="Memory pool your loaded tools draw from." />
        <Row k="modem" v="Faster downloads mean smaller trace spikes when you take a file." />
        <Row k="encryption" v="Multiplies down the trace speed — live and post-disconnect." />
        <Row k="scanner" v="How far off your gateway you can see. Better scanners see further and clearer." />
        <Row k="sensor" v="Reads the other operators on the wire — cover, rivals, intent." />
        <Row k="soundcard" v="What the tracker sounds like. Purely atmosphere." />
        <Row k="motion" v="A proximity readout in the taskbar. Reads the room, changes nothing." />

        <Sub>software categories</Sub>
        <Row k="cracker" v="Password / proxy tools. Pre-decode positions, widen sweet spots." />
        <Row k="proxy" v="Bypasses the perimeter services." />
        <Row k="log" v="Scrubs your prints — better versions leave less anomaly." />
        <Row k="trace" v="Reads out the trace itself — see the note below." />
        <Row k="finance" v="Bank-wash tools. Money movement." />
        <Row k="ai" v="Answers adaptive defenders." />
        <Row k="lan" v="Traverses internal networks past the perimeter." />
        <Row k="wallet" v="Cryptographic accounts and off-ramp." />
        <Row k="social" v="Phishing. Buys a credential without touching the wire." />

        <Sub>the loadout</Sub>
        <P>
          Not every tool runs at once. Your <Term>loadout</Term> is limited by
          CPU slots (how many at once) and RAM (their combined weight). Some
          tools also need CPU, GPU or bandwidth budget — the store lists the
          requirements up front, and colours the ones you cannot yet meet.
        </P>

        <Log>
          Instruments are free. Tools that <em>read</em> the situation rather
          than act on it — trace tracker, sensor — do not take a loadout
          slot. Owning them switches the readout on.
        </Log>
      </>
    ),
  },

  {
    slug: 'markets',
    file: '08_the-markets.txt',
    title: 'the markets',
    size: '2.2k',
    hook: 'stocks · brokers · vault',
    render: () => (
      <>
        <Lede>Money moves in three places, each with its own rules.</Lede>

        <Shot
          src={`${import.meta.env.BASE_URL}manual/market.png`}
          file="market.png"
          caption="sparklines per ticker · positions column · long / short"
        />

        <Sub>stock market</Sub>
        <P>
          Six real companies, prices drift each tick. Sabotaging a host tanks
          its parent company's stock 8–22% next tick — buy short before, cover
          after. Trading a stock you sabotage adds insider heat. Longs are
          capped so the market cannot replace mission income.
        </P>

        <Sub>broker demand</Sub>
        <P>
          Twelve sectors rotate demand every few in-game hours. One goes HOT
          (best sell price), three are WARM, the rest COLD. Selling stolen
          data into a hot sector pays a large multiplier; into a cold one, a
          fraction. IRC will occasionally post which sector is running.
        </P>

        <Sub>the vault</Sub>
        <P>Everything you took off a host lands here, sorted onto three shelves:</P>
        <Bul>
          <Term>CONTRACT</Term> — a file or record an open job is waiting for.
          Deliver it, or sell it and forfeit the job.
        </Bul>
        <Bul>
          <Term>RECON</Term> — dumps, maps and other things you APPLY rather
          than sell.
        </Bul>
        <Bul>
          <Term>STOLEN DATA</Term> — everything else. Sell at the broker desk.
        </Bul>
        <P>
          The freelance resale price is a fraction of a contracted delivery —
          on purpose. Selling is a trickle, never a replacement for the job it
          came from.
        </P>

        <Log tone="warn">
          One payday per file. A file you already exfiltrated is{' '}
          <em>flooded</em> if you take it again — the broker already has it.
          The first grab is worth everything; the second is worth nothing.
        </Log>
      </>
    ),
  },

  {
    slug: 'keys',
    file: '09_hotkeys.txt',
    title: 'hotkeys',
    size: '1.6k',
    hook: 'the keyboard reference',
    render: () => (
      <>
        <Lede>
          The complete list. The one-page overlay is <Kbd>?</Kbd> at any time
          — this is the printed version for reference.
        </Lede>

        <Sub>in a hack</Sub>
        <Row k="Space" v="ProxyBreaker — boost / commit the current layer" />
        <Row k="Enter" v="PasswordCracker — attempt an early guess" />
        <Row k="D" v="LogDeleter — prioritise this hop for scrubbing" />
        <Row k="Esc" v="Bail out — disconnect from any phase, no penalty" />

        <Sub>the gateway</Sub>
        <Row k="Space" v="Pause / resume the clock (outside a hack)" />
        <Row k="Esc" v="Pause menu (outside a hack)" />
        <Row k="?" v="Toggle the short-form hotkeys overlay" />
        <Row k="Alt+Q" v="Cycle open windows (+Shift to reverse; release Alt to commit)" />
        <Row k="Alt+1..7" v="Jump to mail · contracts · netmap · store · gateway · market · console" />
        <Row k="Wheel over taskbar" v="Cycle windows" />

        <Sub>mouse</Sub>
        <Row k="drag title bar" v="drag anywhere; drag to a screen edge to snap" />
        <Row k="dbl-click title" v="maximise / restore" />
        <Row k="NetMap · drag node" v="rearrange the map — [RESET LAYOUT] undoes it" />
        <Row k="NetMap · Ctrl+wheel" v="zoom · drag empty space to pan" />
        <Row k="right-click taskbar" v="focus / minimize / close" />
      </>
    ),
  },

  {
    slug: 'field',
    file: '10_field-notes.txt',
    title: 'field notes',
    size: '1.9k',
    hook: 'small habits that add up',
    render: () => (
      <>
        <Lede>
          Practical habits, in no particular order. Nothing here is a spoiler
          — all of it is legible from the UI, but only after you have hit the
          consequences at least once.
        </Lede>

        <Sub>on time</Sub>
        <Bul>
          Reading is cheap during ACCESS — the trace idles. Downloading and
          deed-verbs each cost a discrete spike. Plan the order.
        </Bul>
        <Bul>
          A file has only one first grab. Take everything you want the{' '}
          <em>first</em> time you are inside.
        </Bul>

        <Sub>on prints</Sub>
        <Bul>
          Scrub any host you plan to re-visit. An unnoticed print is a
          foothold; a noticed one is a bounty.
        </Bul>
        <Bul>
          Better log software leaves less residue. A cheap scrubber is a
          delay, not an erasure.
        </Bul>

        <Sub>on money</Sub>
        <Bul>
          Contracted delivery pays far more than freelance resale. If a job
          wants a file, deliver it — do not sell it.
        </Bul>
        <Bul>
          Watch the sector rotation. The same file can be worth 3× depending
          on when you offload it.
        </Bul>

        <Sub>on routing</Sub>
        <Bul>
          The route summary quotes the exact trace multiplier before you
          connect. Read it.
        </Bul>
        <Bul>
          A neutral operator on a hop is free cover. Look at the map before
          starting a job, not while you are inside.
        </Bul>

        <Sub>on the shell</Sub>
        <P>
          <Term>console.exe</Term> mirrors most UI verbs. Every command Tab
          can complete is safe to try. The shell answers a lot of things
          people try to type — enough that it is worth trying to type them.
        </P>
      </>
    ),
  },
];

/** ── The overlay ───────────────────────────────────────────────────────── */

export function ManualOverlay() {
  const open = useUIStore((s) => s.manualOpen);
  const close = useUIStore((s) => s.closeManual);
  const section = useUIStore((s) => s.manualSection);
  const setSection = useUIStore((s) => s.setManualSection);
  const scroller = useRef<HTMLDivElement>(null);
  // % scrolled through the active section — the status line's byte-offset
  // column reads out of this, so the footer is a live instrument rather than
  // dressing. Zero on section switch, updates on scroll.
  const [scrollPct, setScrollPct] = useState(0);

  // Only Esc closes — clicking outside would be a footgun on a long-read.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      // Section navigation matches `less(1)`: n / N (case-insensitive) walk
      // sections forward and back. Keeps a mouse-free reader flowing.
      if (e.key === 'n' || e.key === 'N') {
        const dir = e.shiftKey ? -1 : 1;
        const idx = SECTIONS.findIndex((s) => s.slug === section);
        if (idx === -1) return;
        const next = SECTIONS[(idx + dir + SECTIONS.length) % SECTIONS.length];
        setSection(next.slug);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close, section, setSection]);

  // Snap to the top of the scroll pane whenever the section changes, so a rail
  // click always lands on the section masthead rather than mid-page.
  useEffect(() => {
    if (!open) return;
    const el = scroller.current;
    if (el) {
      el.scrollTop = 0;
      setScrollPct(0);
    }
  }, [open, section]);

  const activeIndex = useMemo(
    () => Math.max(0, SECTIONS.findIndex((s) => s.slug === section)),
    [section],
  );
  const active = SECTIONS[activeIndex] ?? SECTIONS[0];

  if (!open) return null;

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const max = Math.max(1, el.scrollHeight - el.clientHeight);
    setScrollPct(Math.round((el.scrollTop / max) * 100));
  };

  return (
    <div
      className="fixed inset-0 z-[19500] bg-background/94 backdrop-blur-md flex items-stretch justify-center font-mono p-6"
      role="dialog"
      aria-label="Field manual"
    >
      <div className="w-[1080px] max-w-[96vw] h-full max-h-full border border-border-hot bg-surface elev-raised flex flex-col">
        {/* ── shell-prompt masthead ────────────────────────────────────── */}
        <div
          className="flex items-center justify-between gap-3 px-4 h-9 border-b border-border-hot shrink-0 select-none"
          style={{
            background: 'linear-gradient(180deg, rgb(var(--color-surface-raised)) 0%, rgb(var(--color-surface)) 100%)',
          }}
        >
          <div className="flex items-baseline gap-2 min-w-0 type-micro tracking-wide truncate">
            <span className="text-primary-dim">phantom@gateway</span>
            <span className="text-muted">:</span>
            <span className="text-accent">~/docs</span>
            <span className="text-muted">$</span>
            <span className="text-text">less</span>{' '}
            <span className="text-primary truncate">handbook.txt</span>
          </div>
          <button
            onClick={() => {
              SoundEngine.uiClick();
              close();
            }}
            type="button"
            aria-label="Close manual"
            className="w-6 h-6 flex items-center justify-center type-body text-muted hover:text-danger hover:bg-danger/15 leading-none"
          >
            ×
          </button>
        </div>

        {/* ── body: rail + reader ──────────────────────────────────────── */}
        <div className="flex flex-1 min-h-0">
          {/* rail — an `ls -1` of the handbook */}
          <nav
            className="w-[236px] shrink-0 border-r border-border bg-background overflow-y-auto"
            aria-label="Manual sections"
          >
            <div className="type-micro text-primary-dim tracking-wider px-3 py-2 border-b border-border select-none">
              <span className="text-muted">$</span> ls -1 handbook/
            </div>
            {SECTIONS.map((s, i) => {
              const isActive = s.slug === section;
              const num = i.toString().padStart(2, '0');
              return (
                <button
                  key={s.slug}
                  type="button"
                  onClick={() => {
                    SoundEngine.uiClick();
                    setSection(s.slug);
                  }}
                  className={[
                    'w-full text-left px-3 py-1.5 transition-colors block group',
                    isActive
                      ? 'bg-primary-ghost/40 text-primary'
                      : 'text-text hover:bg-surface hover:text-primary',
                  ].join(' ')}
                >
                  <div className="type-micro tracking-wider flex items-center gap-1.5 tabular-nums">
                    <span
                      className={
                        isActive
                          ? 'text-primary w-3 shrink-0'
                          : 'text-primary-dim w-3 shrink-0'
                      }
                      aria-hidden
                    >
                      {isActive ? '▸' : ' '}
                    </span>
                    <span
                      className={
                        isActive ? 'text-primary-dim' : 'text-muted'
                      }
                    >
                      {num}
                    </span>
                    <span className="truncate flex-1">{s.file}</span>
                    <span className="text-muted shrink-0">{s.size}</span>
                  </div>
                  <div className="type-micro text-muted tracking-wide pl-[26px] truncate">
                    {s.hook}
                  </div>
                </button>
              );
            })}
            <div className="px-3 py-2 mt-2 border-t border-border type-micro text-border-hot leading-snug select-none">
              <div className="text-primary-dim tracking-wider mb-1">
                <span className="text-muted">$</span> help
              </div>
              <div className="flex items-baseline gap-2">
                <Kbd>N</Kbd>
                <span>next section</span>
              </div>
              <div className="flex items-baseline gap-2">
                <Kbd>Shift</Kbd>+<Kbd>N</Kbd>
                <span>previous</span>
              </div>
              <div className="flex items-baseline gap-2">
                <Kbd>Esc</Kbd>
                <span>close</span>
              </div>
            </div>
          </nav>

          {/* reader */}
          <div
            ref={scroller}
            onScroll={onScroll}
            className="flex-1 overflow-y-auto px-8 py-6"
            style={{ scrollbarGutter: 'stable' }}
          >
            <div className="max-w-[760px] mx-auto">
              <FileHead index={activeIndex} section={active} />
              {active.render()}
              <div className="mt-10 type-micro text-primary-dim tracking-widest select-none flex items-center gap-2">
                <span>─── EOF ───</span>
                <span
                  className="flex-1 h-px"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(to right, rgb(var(--color-border)) 0 4px, transparent 4px 8px)',
                  }}
                />
                <span className="text-muted">§ {activeIndex.toString().padStart(2, '0')}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── less(1)-style status bar ─────────────────────────────────── */}
        <div className="flex items-center justify-between px-4 h-7 border-t border-border-hot bg-background shrink-0 type-micro text-muted tracking-wider tabular-nums select-none">
          <div className="flex items-center gap-3">
            <span className="text-primary">handbook.txt</span>
            <span className="text-border-hot">·</span>
            <span>
              § <span className="text-text">
                {(activeIndex + 1).toString().padStart(2, '0')}
              </span>
              <span className="text-border-hot">/</span>
              {SECTIONS.length.toString().padStart(2, '0')}
            </span>
            <span className="text-border-hot">·</span>
            <span>
              {scrollPct.toString().padStart(2, '0')}
              <span className="text-border-hot">%</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span>
              <Kbd>N</Kbd> next{' '}
              <Kbd>Shift</Kbd>+<Kbd>N</Kbd> prev{' '}
              <Kbd>Esc</Kbd> quit
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
