import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * The Field Manual. A full-screen documentation surface, deliberately NOT a
 * windowed app — it has to render above the Start Menu, the boot cockpit AND
 * the desktop, so the same entry works before, during and after a run.
 *
 * Structure mirrors HotkeysOverlay (§8a.18 pointer-transparent chrome), but
 * bigger, sectioned and with a persistent side rail. Spoiler-free: describes
 * the mechanisms the player can already see (loops, apps, hotkeys, hardware)
 * and deliberately doesn't touch the story arc, the cheat codes, the Cold
 * Approach chain shape, or the antagonist's ladder.
 */
interface Section {
  slug: string;
  title: string;
  /** One-line hook in the rail, kept short — the rail is 200px wide. */
  hook: string;
  render: () => ReactElement;
}

/** ── Reusable presenters ────────────────────────────────────────────────── */

function H({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-primary text-[20px] font-semibold tracking-[0.14em] uppercase mb-1">
      {children}
    </h2>
  );
}

function Lede({ children }: { children: React.ReactNode }) {
  return (
    <p className="type-body text-text leading-relaxed mb-5 max-w-[68ch]">
      {children}
    </p>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="type-micro text-primary-dim tracking-[0.24em] uppercase mt-6 mb-2 pb-1 border-b border-border">
      {children}
    </h3>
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

function Callout({
  tone = 'note',
  title,
  children,
}: {
  tone?: 'note' | 'warn' | 'tip';
  title: string;
  children: React.ReactNode;
}) {
  const tones = {
    note: 'border-border-hot text-text',
    warn: 'border-danger/40 text-text',
    tip: 'border-primary-dim text-text',
  } as const;
  const labels = {
    note: '// NOTE',
    warn: '// WARN',
    tip: '// TIP',
  } as const;
  const labelTone = {
    note: 'text-primary-dim',
    warn: 'text-danger',
    tip: 'text-primary',
  } as const;
  return (
    <div className={`border ${tones[tone]} bg-surface p-3 my-4 max-w-[68ch] elev-flat`}>
      <div className={`type-micro tracking-[0.24em] mb-1 ${labelTone[tone]}`}>
        {labels[tone]} · {title}
      </div>
      <div className="type-body leading-relaxed">{children}</div>
    </div>
  );
}

function Row({
  k,
  v,
}: {
  k: React.ReactNode;
  v: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-4 mb-1.5">
      <span className="min-w-[132px] shrink-0 type-micro text-accent tracking-widest">
        {k}
      </span>
      <span className="type-body text-text leading-snug">{v}</span>
    </div>
  );
}

function Ascii({ children }: { children: React.ReactNode }) {
  return (
    <pre className="type-micro text-primary-dim leading-tight my-4 whitespace-pre overflow-x-auto border border-border bg-background p-3 elev-flat">
      {children}
    </pre>
  );
}

function Shot({
  src,
  caption,
}: {
  src: string;
  caption?: string;
}) {
  return (
    <figure className="my-5 max-w-[720px]">
      <div className="border border-border-hot bg-background elev-flat overflow-hidden">
        {/* No lazy loading — the manual is opened by choice and the shots are
            small. Object-contain keeps the shot legible regardless of zoom. */}
        <img
          src={src}
          alt={caption ?? ''}
          className="block w-full h-auto"
          draggable={false}
        />
      </div>
      {caption && (
        <figcaption className="type-micro text-muted tracking-wider mt-1.5">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

/** ── Sections ──────────────────────────────────────────────────────────── */

const SECTIONS: Section[] = [
  {
    slug: 'intro',
    title: 'THE JOB',
    hook: 'who you are · what you do',
    render: () => (
      <>
        <H>the job</H>
        <Lede>
          You woke on a stolen off-shore gateway. It boots, and you are somebody
          who takes contracts. You do not break into the building. You break
          into a machine somewhere else, from this one, over the wire.
        </Lede>

        <H3>the loop</H3>
        <Ascii>{`  pick a contract  →  build a bounce  →  break in
                              ↓
              scrub logs  ←  do the deed  ←  time it`}</Ascii>
        <P>
          Every job is that shape. The gateway shows you contracts, a map, and
          a bank; the details are all how those three combine on the way to a
          payout before the trace closes.
        </P>

        <H3>rules of the room</H3>
        <P>
          <Term>Mouse first, keyboard everywhere.</Term> Every action can be
          reached with a pointer. A console exists (Alt+7) if you like typing;
          it is never required.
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

        <Callout tone="tip" title="press ? for the short list">
          A one-page keyboard reference is one keystroke away in-game. This
          manual is the long form; the overlay is the quick one.
        </Callout>
      </>
    ),
  },

  {
    slug: 'gateway',
    title: 'THE GATEWAY',
    hook: 'your desktop OS',
    render: () => (
      <>
        <H>the gateway</H>
        <Lede>
          The gateway is a machine you sit at. Everything you can do runs
          inside one of its windows. It reboots when you re-roll an identity;
          the taskbar and the news ticker are the same across every screen.
        </Lede>

        <Shot
          src="/manual/desktop.png"
          caption="fresh boot · netmap, contracts and mail land in the cockpit"
        />

        <H3>the taskbar</H3>
        <P>
          Grouped by what you are doing rather than by launch order —{' '}
          <Term>OPS</Term> (targets and traces), <Term>ECON</Term> (things
          worth money), <Term>INTEL</Term> (things worth knowing). Click an
          icon to open its window; click it again to bring it forward or send
          it to sleep. Right-click for a focus / minimize / close menu.
        </P>
        <P>
          At the far right, the status cluster: <Term>HEAT</Term> (how much
          attention you have drawn), <Term>REP</Term> (which tier of work you
          get offered), credits, and the in-game clock. Numbers pulse when
          they move — up in accent, down in warm.
        </P>

        <H3>windows</H3>
        <ul className="type-body text-text leading-relaxed max-w-[68ch] pl-5 list-none space-y-1 mb-4">
          <li>
            <Term>›</Term> drag a title bar to a screen edge to snap it — half,
            quarter, or full screen. A ghost preview shows where it will land.
          </li>
          <li>
            <Term>›</Term> double-click a title bar to maximise / restore.
          </li>
          <li>
            <Term>›</Term> resize from the right and bottom edges as well as
            the corner.
          </li>
          <li>
            <Term>›</Term> <Kbd>Alt</Kbd>+<Kbd>Q</Kbd> cycles open windows.
            Hold Alt, tap Q; release Alt to commit. <Kbd>Alt</Kbd>+
            <Kbd>1..7</Kbd> jumps straight to an app.
          </li>
        </ul>

        <H3>the trace HUD</H3>
        <P>
          Top-right, always on. Idle it collapses to a one-line{' '}
          <Term>TRACE · IDLE</Term> rail; the moment you arm a route or connect
          it unfolds and starts reading the live climb. When it fills, they
          have you. The screen edge picks up a warm frame past 75% — that is
          the moment to bail if you have not already.
        </P>

        <H3>the news ticker</H3>
        <P>
          Top edge. World headlines drift past in grey; anything you personally
          caused flares green. The market reacts to it a few ticks later.
        </P>
      </>
    ),
  },

  {
    slug: 'apps',
    title: 'THE APPS',
    hook: 'what each window is for',
    render: () => (
      <>
        <H>the apps</H>
        <Lede>
          A short tour. Every entry here has a taskbar icon; every icon has a
          tooltip if you forget which is which.
        </Lede>

        <H3>OPS · targets &amp; traces</H3>
        <Row k="netmap.exe" v="The world graph. Discover, route, connect." />
        <Row k="contracts.exe" v="Contracts on offer. Filter, negotiate, accept." />
        <Row k="logscrub.exe" v="Your footprints on hosts you have breached." />
        <Row k="investigate.exe" v="Leads you are chasing across contracts." />

        <H3>ECON · things worth money</H3>
        <Row k="vault.exe" v="Stolen files, dumps and keys. Sell / deliver / apply." />
        <Row k="darkmarket.exe" v="Software store — the tools your kit runs." />
        <Row k="gateway.exe" v="Hardware you can bolt into the machine." />
        <Row k="market.exe" v="Stock market. Ordinary trades and shorts." />

        <H3>INTEL · things worth knowing</H3>
        <Row k="mail.exe" v="Employers, story, unread badge on the taskbar." />
        <Row k="notices.exe" v="Every toast, still readable after it faded." />
        <Row k="intel.exe" v="Dossiers you have assembled by reading records." />
        <Row k="irc.exe" v="Underground channels. Ambient banter, some tips." />
        <Row k="console.exe" v="Power-user shell. Optional. tab-completes." />
        <Row k="tracker.exe" v="The gateway soundtrack. Purely atmosphere." />
        <Row k="trophies.exe" v="Achievements you have earned so far." />

        <Callout tone="note" title="singletons">
          Each app is a singleton window. Clicking a taskbar icon toggles it —
          open / focus / minimize. The size and position you left it at is
          remembered.
        </Callout>
      </>
    ),
  },

  {
    slug: 'contracts',
    title: 'CONTRACTS',
    hook: 'work · negotiation · factions',
    render: () => (
      <>
        <H>contracts</H>
        <Lede>
          The mission board. Employers post work; you accept a job and it moves
          into your active list. Contracts refresh on their own — the board
          never runs dry.
        </Lede>

        <Shot
          src="/manual/contracts.png"
          caption="the mission board · target · payout · deadline · faction"
        />

        <H3>anatomy of a contract</H3>
        <ul className="type-body text-text leading-relaxed max-w-[68ch] pl-5 list-none space-y-1 mb-4">
          <li>
            <Term>›</Term> <Term>Target</Term> — one server on the map. Its
            security level is quoted up front.
          </li>
          <li>
            <Term>›</Term> <Term>Verb</Term> — what the employer wants done:
            steal a file, delete a record, plant evidence, move money, and
            others.
          </li>
          <li>
            <Term>›</Term> <Term>Payout &amp; rep</Term> — credits on
            completion, plus a small rep bump.
          </li>
          <li>
            <Term>›</Term> <Term>Deadline</Term> — in ticks. Miss it and the
            job burns; take it fast for a bonus.
          </li>
          <li>
            <Term>›</Term> <Term>Faction</Term> — a coloured badge. Accepting
            aligned work aligns you.
          </li>
        </ul>

        <H3>negotiate before you accept</H3>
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

        <H3>deliverables vs. direct verbs</H3>
        <P>
          <Term>Direct verbs</Term> resolve inside the hack: you land the
          action, you get paid. <Term>Deliverables</Term> want a specific file
          or record e-mailed back — the deed is only half the job. The employer
          will ask; find and attach the right one in the Vault when replying.
        </P>

        <Callout tone="warn" title="watch the CONTESTED tag">
          A contract flagged CONTESTED is one other operators want too. It is
          not a guarantee they will race you — it is a market signal, so you
          can decide before entering the race.
        </Callout>
      </>
    ),
  },

  {
    slug: 'netmap',
    title: 'NETMAP',
    hook: 'the world · routes · cover · wear',
    render: () => (
      <>
        <H>netmap</H>
        <Lede>
          The world is a graph. Every server is a card; the wires between them
          are the paths a signal can take. Click a card to add it to your
          bounce route; click it again to drop it — the chain closes around the
          gap.
        </Lede>

        <Shot
          src="/manual/netmap.png"
          caption="netmap · dashed line = live bounce · badges = wear, cover, foothold"
        />

        <H3>bounce routes</H3>
        <P>
          A route is an ordered list of hops from your gateway to a target.
          More hops slow the trace. Banks and government nodes slow it hardest
          when routed through — but they cost more to bounce off when
          discovered.
        </P>

        <H3>wear</H3>
        <P>
          Reusing the same hop makes the trace faster next time. The node
          starts warm; keep using it and it flips to <Term>◉ WATCHED</Term>{' '}
          with a live multiplier printed on the card and in the route summary.
          Vary your route.
        </P>

        <H3>cover traffic</H3>
        <P>
          Other operators drift across the map. A <Term>neutral</Term> agent
          parked on a hop hides your traffic — that hop takes no wear and the
          trace runs slower. A <Term>rival</Term> on a hop does the opposite:
          they tip the house off. Cover is perishable — agents move every few
          ticks — so the opportunity only exists at the moment you build the
          route.
        </P>

        <H3>footholds</H3>
        <P>
          Reaching a target's access phase quietly plants a back door. For a
          while, re-connecting to that host skips the front door entirely (no
          proxy, no password). It is telegraphed with{' '}
          <Term>⌂ FOOTHOLD</Term> on the map. It expires with time — and dies
          the moment your logs on that host are noticed. Scrub, and it stays
          warm.
        </P>

        <Callout tone="tip" title="drag to rearrange">
          Nodes can be dragged. The layout is remembered per save. `[RESET
          LAYOUT]` returns to the stock arrangement. Ctrl+scroll zooms.
        </Callout>
      </>
    ),
  },

  {
    slug: 'hack',
    title: 'INSIDE THE HACK',
    hook: 'the breach, phase by phase',
    render: () => (
      <>
        <H>inside the hack</H>
        <Lede>
          Connecting fills the screen. The trace runs the whole time — visible
          as a bar at the top of the overlay. Every phase has a bail button;
          you can leave any time. Getting caught only happens if the bar fills
          while you are still inside.
        </Lede>

        <Ascii>{`connect  →  proxy  →  password  →  ACCESS  →  scrub  →  out`}</Ascii>

        <H3>connect</H3>
        <P>
          Handshake and dial-tone. A few seconds of atmosphere while the route
          settles. Nothing to do here.
        </P>

        <H3>proxy</H3>
        <P>
          Layered ciphers. Each layer shows a substitution key and a coded
          challenge. Decode it and click the right symbol in order. Wrong
          click = trace bump + reshuffle. Higher-version proxy software
          pre-decodes a few positions for you.
        </P>

        <H3>password</H3>
        <P>
          A cursor sweeps across a bar. Click (or <Kbd>Space</Kbd>) when it is
          over the sweet spot. Miss and the trace spikes. Higher-version
          crackers widen the sweet spot; earned mastery adds a little more.
        </P>

        <H3>access</H3>
        <P>
          You are inside. Every host has services on the left rail: files,
          records, logs, sector-specific verbs. Read, download, execute the
          contracted verb. Reading is cheap; downloading and the deed itself
          add a small trace spike each. Take what you came for, then get out.
        </P>
        <P>
          <Term>Objective-gated:</Term> completion only banks when the deed
          actually lands. Bailing keeps the deed if you already did it, but
          leaves an unscrubbed footprint.
        </P>

        <H3>scrub</H3>
        <P>
          The exit routine. LogDeleter walks each hop in your bounce, prints
          your traces off it, and drops the connection cleanly. Prioritise the
          most-fingerprinted hop first with <Kbd>D</Kbd>. Or hit{' '}
          <Kbd>Esc</Kbd> and bail — you keep the deed, but you leave a print.
        </P>

        <Callout tone="warn" title="disconnecting is not the same as scrubbing">
          Bailing (Esc) leaves a footprint on the host. Scrubbing walks the
          route and wipes it. Both let you keep what you took. The
          consequences of unscrubbed prints live in the next section.
        </Callout>
      </>
    ),
  },

  {
    slug: 'aftermath',
    title: 'AFTERMATH',
    hook: 'logs · heat · bounties',
    render: () => (
      <>
        <H>aftermath</H>
        <Lede>
          Getting out of a target is not the end of the job. Prints, heat, and
          the market's attention all outlive the connection.
        </Lede>

        <H3>logs &amp; deferred notice</H3>
        <P>
          Every host you touch keeps an access log. Scrubbing it during the
          hack costs nothing. Leaving without scrubbing plants a print — it
          sits unnoticed for a while, then a maintainer spots it. Once
          noticed, that host earns you heat, and preloads trace on every
          future breach of it, until you scrub. Open <Term>logscrub.exe</Term>{' '}
          to see everything you are carrying; reconnecting to scrub only takes
          a tick.
        </P>

        <H3>heat</H3>
        <P>
          Persistent, decays slowly. Forced disconnects and rejected payloads
          add heat. High heat speeds every trace, and at the top of the scale
          it can burn your best tool. Watch the taskbar readout.
        </P>

        <H3>bounties</H3>
        <P>
          A noticed footprint can post a bounty on you — a contract on your
          own gateway, listed on the same board you take work from. You cannot
          accept it, obviously, and the board flags it clearly. Counterplay:
          scrub before an operator picks it up, or falsify the evidence so it
          resolves against a decoy. Or buy it out. Or shake the hunter when
          they arrive.
        </P>

        <Callout tone="tip" title="the hardware that reads the room">
          A gateway motion sensor (a hardware axis) puts a{' '}
          <Term>PROX</Term> readout in the taskbar. It reads how close the
          house is to your machine — it never changes what happens, only what
          you can see coming.
        </Callout>
      </>
    ),
  },

  {
    slug: 'upgrade',
    title: 'UPGRADING',
    hook: 'hardware · software',
    render: () => (
      <>
        <H>upgrading</H>
        <Lede>
          Money buys two things: hardware in the gateway, and software you can
          run on it. Both scale exponentially — later tiers are much more
          expensive than earlier ones.
        </Lede>

        <Shot
          src="/manual/hardware.png"
          caption="gateway.exe · every axis has a role · none of them is decoration"
        />

        <H3>hardware axes</H3>
        <Row k="CPU · slots" v="How many tools you can run at once." />
        <Row k="CPU · level" v="Total compute budget for tools that demand it." />
        <Row k="RAM" v="Memory pool your loaded tools draw from." />
        <Row k="Modem" v="Faster downloads mean smaller trace spikes when you take a file." />
        <Row k="Encryption" v="Multiplies down the trace speed — both live and post-disconnect." />
        <Row k="Scanner" v="How far off your gateway you can see. Better scanners see further and clearer." />
        <Row k="Sensor" v="Reads the other operators on the wire — cover, rivals, intent." />
        <Row k="Sound Card" v="What the tracker sounds like. Purely atmosphere." />
        <Row k="Motion" v="A proximity readout in the taskbar. Reads the room, changes nothing." />

        <H3>software categories</H3>
        <Row k="Cracker" v="Password / proxy tools. Pre-decode positions, widen sweet spots." />
        <Row k="Proxy" v="Bypasses the perimeter services." />
        <Row k="Log" v="Scrubs your prints — better versions leave less anomaly." />
        <Row k="Trace" v="Reads out the trace itself — see below." />
        <Row k="Finance" v="Bank-wash tools. Money movement." />
        <Row k="AI" v="Answers adaptive defenders." />
        <Row k="LAN" v="Traverses internal networks past the perimeter." />
        <Row k="Wallet" v="Cryptographic accounts and off-ramp." />
        <Row k="Social" v="Phishing. Buys a credential without touching the wire." />

        <H3>the loadout</H3>
        <P>
          Not every tool runs at once. Your <Term>loadout</Term> is limited by
          CPU slots (how many at once) and RAM (their combined weight). Some
          tools also need CPU, GPU or bandwidth budget — the store lists the
          requirements up front, and colours the ones you cannot yet meet.
        </P>

        <Callout tone="note" title="instruments are free">
          Tools that <em>read</em> the situation rather than act on it —
          trace tracker, sensor — do not take a loadout slot. Owning them
          switches the readout on.
        </Callout>
      </>
    ),
  },

  {
    slug: 'markets',
    title: 'THE MARKETS',
    hook: 'stocks · brokers · vault',
    render: () => (
      <>
        <H>the markets</H>
        <Lede>
          Money moves in three places, each with its own rules.
        </Lede>

        <Shot
          src="/manual/market.png"
          caption="market.exe · sparklines per ticker · positions column · long / short"
        />

        <H3>stock market</H3>
        <P>
          Six real companies, prices drift each tick. Sabotaging a host tanks
          its parent company's stock 8–22% next tick — buy short before, cover
          after. Trading a stock you sabotage adds insider heat.
        </P>
        <P>
          <Term>Longs</Term> are capped so the market cannot replace mission
          income.
        </P>

        <H3>broker demand</H3>
        <P>
          Twelve sectors rotate demand every few in-game hours. One goes HOT
          (best sell price), three are WARM, the rest COLD. Selling stolen
          data into a hot sector pays a large multiplier; into a cold one, a
          fraction. IRC will occasionally post which sector is running.
        </P>

        <H3>the vault</H3>
        <P>
          Everything you took off a host lands here, sorted onto three shelves:
        </P>
        <ul className="type-body text-text leading-relaxed max-w-[68ch] pl-5 list-none space-y-1 mb-4">
          <li>
            <Term>›</Term> <Term>CONTRACT</Term> — a file or record an open
            job is waiting for. Deliver it, or sell it and forfeit the job.
          </li>
          <li>
            <Term>›</Term> <Term>RECON</Term> — dumps, maps and other things
            you APPLY rather than sell.
          </li>
          <li>
            <Term>›</Term> <Term>STOLEN DATA</Term> — everything else. Sell at
            the broker desk.
          </li>
        </ul>
        <P>
          The freelance resale price is a fraction of a contracted delivery —
          on purpose. Selling is a trickle, never a replacement for the job it
          came from.
        </P>

        <Callout tone="warn" title="one payday per file">
          A file you already exfiltrated once is <em>flooded</em> if you take
          it again. The broker already has it. The first grab is worth
          everything; the second is worth nothing.
        </Callout>
      </>
    ),
  },

  {
    slug: 'keys',
    title: 'HOTKEYS',
    hook: 'the keyboard reference',
    render: () => (
      <>
        <H>hotkeys</H>
        <Lede>
          The complete list. The one-page overlay is <Kbd>?</Kbd> at any time
          — this is the printed version for reference.
        </Lede>

        <H3>in a hack</H3>
        <Row k="Space" v="ProxyBreaker — boost / commit the current layer" />
        <Row k="Enter" v="PasswordCracker — attempt an early guess" />
        <Row k="D" v="LogDeleter — prioritise this hop for scrubbing" />
        <Row k="Esc" v="Bail out — disconnect from any phase, no penalty" />

        <H3>the gateway</H3>
        <Row k="Space" v="Pause / resume the clock (outside a hack)" />
        <Row k="Esc" v="Pause menu (outside a hack)" />
        <Row k="?" v="Toggle the short-form hotkeys overlay" />
        <Row k="Alt+Q" v="Cycle open windows (+Shift to reverse; release Alt to commit)" />
        <Row k="Alt+1..7" v="Jump to mail · contracts · netmap · store · gateway · market · console" />
        <Row k="Wheel over taskbar" v="Cycle windows" />

        <H3>mouse</H3>
        <Row k="drag title bar" v="drag anywhere; drag to a screen edge to snap" />
        <Row k="dbl-click title" v="maximise / restore" />
        <Row k="NetMap · drag node" v="rearrange the map — [RESET LAYOUT] undoes it" />
        <Row k="NetMap · Ctrl+wheel" v="zoom · drag empty space to pan" />
        <Row k="right-click taskbar icon" v="focus / minimize / close" />
      </>
    ),
  },

  {
    slug: 'field',
    title: 'FIELD NOTES',
    hook: 'small habits that add up',
    render: () => (
      <>
        <H>field notes</H>
        <Lede>
          Practical habits, in no particular order. Nothing here is a spoiler
          — all of it is legible from the UI, but only after you have hit the
          consequences at least once.
        </Lede>

        <H3>on time</H3>
        <ul className="type-body text-text leading-relaxed max-w-[68ch] pl-5 list-none space-y-1 mb-3">
          <li>
            <Term>›</Term> Reading is cheap during ACCESS — the trace idles.
            Downloading and deed-verbs each cost a discrete spike. Plan the
            order.
          </li>
          <li>
            <Term>›</Term> A file has only one first grab. Take everything you
            want the <em>first</em> time you are inside.
          </li>
        </ul>

        <H3>on prints</H3>
        <ul className="type-body text-text leading-relaxed max-w-[68ch] pl-5 list-none space-y-1 mb-3">
          <li>
            <Term>›</Term> Scrub any host you plan to re-visit. An unnoticed
            print is a foothold; a noticed one is a bounty.
          </li>
          <li>
            <Term>›</Term> Better log software leaves less residue. A cheap
            scrubber is a delay, not an erasure.
          </li>
        </ul>

        <H3>on money</H3>
        <ul className="type-body text-text leading-relaxed max-w-[68ch] pl-5 list-none space-y-1 mb-3">
          <li>
            <Term>›</Term> Contracted delivery pays far more than freelance
            resale. If a job wants a file, deliver it — do not sell it.
          </li>
          <li>
            <Term>›</Term> Watch the sector rotation. The same file can be
            worth 3× depending on when you offload it.
          </li>
        </ul>

        <H3>on routing</H3>
        <ul className="type-body text-text leading-relaxed max-w-[68ch] pl-5 list-none space-y-1 mb-3">
          <li>
            <Term>›</Term> The route summary quotes the exact trace
            multiplier before you connect. Read it.
          </li>
          <li>
            <Term>›</Term> A neutral operator on a hop is free cover. Look at
            the map before starting a job, not while you are inside.
          </li>
        </ul>

        <H3>on the shell</H3>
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

  // Only Esc closes — clicking outside would be a footgun on a long-read.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  // Snap to the top of the scroll pane whenever the section changes, so a rail
  // click always lands on the section masthead rather than mid-page.
  useEffect(() => {
    if (!open) return;
    const el = scroller.current;
    if (el) el.scrollTop = 0;
  }, [open, section]);

  const active = useMemo(
    () => SECTIONS.find((s) => s.slug === section) ?? SECTIONS[0],
    [section],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[19500] bg-background/92 backdrop-blur-md flex items-stretch justify-center font-mono p-6"
      role="dialog"
      aria-label="Field manual"
    >
      <div className="w-[1080px] max-w-[96vw] h-full max-h-full border border-border-hot bg-surface elev-raised flex flex-col">
        {/* ── masthead ──────────────────────────────────────────────────── */}
        <div
          className="flex items-center justify-between px-5 h-10 border-b border-border-hot flex-shrink-0"
          style={{
            background: 'linear-gradient(180deg, #151a21 0%, #0e1116 100%)',
          }}
        >
          <div className="flex items-baseline gap-4 min-w-0">
            <span className="font-display text-primary text-[14px] font-semibold tracking-[0.3em] uppercase glow-text-green">
              FIELD MANUAL
            </span>
            <span className="type-micro text-muted tracking-[0.22em] truncate">
              PHANTOM//NODE · GATEWAY OS · v2.0.26
            </span>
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

        {/* ── body: rail + scroller ────────────────────────────────────── */}
        <div className="flex flex-1 min-h-0">
          {/* rail */}
          <nav
            className="w-[220px] shrink-0 border-r border-border bg-background overflow-y-auto"
            aria-label="Manual sections"
          >
            <div className="type-micro text-primary-dim tracking-[0.24em] px-4 py-3 border-b border-border">
              // CONTENTS
            </div>
            {SECTIONS.map((s) => {
              const isActive = s.slug === section;
              return (
                <button
                  key={s.slug}
                  type="button"
                  onClick={() => {
                    SoundEngine.uiClick();
                    setSection(s.slug);
                  }}
                  className={[
                    'w-full text-left px-4 py-2.5 border-b border-border transition-colors block',
                    isActive
                      ? 'bg-primary-ghost/40 text-primary'
                      : 'text-text hover:bg-surface hover:text-primary',
                  ].join(' ')}
                >
                  <div className="type-data tracking-widest flex items-center gap-2">
                    <span
                      className={isActive ? 'text-primary' : 'text-primary-dim'}
                    >
                      {isActive ? '▸' : '·'}
                    </span>
                    <span>{s.title}</span>
                  </div>
                  <div className="type-micro text-muted tracking-wider pl-4">
                    {s.hook}
                  </div>
                </button>
              );
            })}
            <div className="p-4 type-micro text-border-hot leading-relaxed">
              <div className="text-primary-dim tracking-[0.22em] mb-1">// EXIT</div>
              <Kbd>Esc</Kbd> closes the manual.
            </div>
          </nav>

          {/* scroller */}
          <div
            ref={scroller}
            className="flex-1 overflow-y-auto p-8"
            style={{
              scrollbarGutter: 'stable',
            }}
          >
            <div className="max-w-[760px] mx-auto">{active.render()}</div>
          </div>
        </div>

        {/* ── footer ────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-5 h-8 border-t border-border flex-shrink-0 type-micro text-border-hot tracking-widest">
          <span>
            SECTION{' '}
            <span className="text-primary">
              {(SECTIONS.findIndex((s) => s.slug === active.slug) + 1)
                .toString()
                .padStart(2, '0')}
            </span>{' '}
            / {SECTIONS.length.toString().padStart(2, '0')}
          </span>
          <span>press ESC to close</span>
        </div>
      </div>
    </div>
  );
}
