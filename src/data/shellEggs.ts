/**
 * The shell's easter eggs.
 *
 * Data, not code: adding one is an entry here and nothing else changes. The
 * engine resolves against it, the Terminal answers from it, the FX bus draws
 * its cue, and the collection tab renders it.
 *
 * These are the OS's own jokes, not the previous owner's hooks. He wired the
 * hooks; this shell shipped with these, from whoever built PHANTOM NODE OS —
 * the same lineage `joshua` belongs to, which was "already in the firmware when
 * he bought the box". They cost nothing, they never mark the save, and unlike
 * his hooks about half of them are Tab-completable, which is why the collection
 * screen does not redact them.
 *
 * Rules enforced by test rather than by convention:
 *
 *   1. No trigger may collide with a debug-hook code. Hooks resolve first,
 *      against the whole line, so a collision would be eaten in silence.
 *   2. `discoverable` must match membership in `GATEWAY_COMMANDS` in both
 *      directions. The collection tab tells the player how many of their
 *      missing eggs are reachable with Tab, and that is only a fair hint if the
 *      flag is true.
 *   3. Every named cue id must resolve in `FxEngine`, or the egg promises an
 *      effect nobody renders.
 *
 * Origin notes are paraphrased prose written for this game. Nothing is quoted
 * from source material, and no logo, image or trademark ships (§10).
 */

import type { ShellEggDef } from '../types/shellEgg';

export const SHELL_EGGS: readonly ShellEggDef[] = [
  // ── upgraded: eggs the command switch already answered ────────────────────
  {
    id: 'matrix',
    trigger: 'matrix',
    title: 'the rain',
    summary:
      'Digital rain over the whole shell, made of your own run — and one column that stays lit.',
    cue: 'digital_rain',
    discoverable: true,
    origin: {
      game: 'The Matrix',
      year: 1999,
      studio: 'Warner Bros. (film)',
      note: 'The falling green code was never meant to be readable. It was built from a sushi cookbook — the production designer photographed characters out of his wife\'s recipe pages, mirrored them, and let them fall. Every terminal that has answered this word since is quoting a picture of raw fish.',
    },
  },
  {
    id: 'rm-rf',
    trigger: 'rm -rf /',
    aliases: ['rm -rf /*', 'rm -fr /', 'sudo rm -rf /'],
    title: 'the bluff',
    summary: 'The gateway appears to delete itself, all the way down to the tube going dark.',
    cue: 'wipe',
    discoverable: false,
    origin: {
      game: 'Unix',
      year: 1971,
      studio: 'Bell Labs',
      note: 'Not a joke anyone wrote — a real command that really does it, and for fifty years the fastest way to end a career. The shell has no undo and asks no questions, which is why every generation of administrators has told the same story about the night somebody typed it into the wrong window.',
    },
  },
  {
    id: 'sudo',
    trigger: 'sudo',
    title: 'this incident will be reported',
    summary: 'The incident is actually reported. Root writes back. Ask a third time and somebody else answers.',
    discoverable: true,
    origin: {
      game: 'sudo',
      year: 1980,
      studio: 'SUNY/Buffalo, then Todd Miller',
      note: 'The threat is real: the failure is logged and, if configured, mailed to the administrator. Almost nobody configures it, so for most of computing history the line has been an empty warning shouted into a file nobody reads. It became a joke because it was one already.',
    },
  },
  {
    id: 'hack-the-planet',
    trigger: 'hack the planet',
    aliases: ['hack planet'],
    title: 'nineteen ninety-five',
    summary: 'The palette flips to 1995 and the wire runs headlines from a very specific summer.',
    cue: 'planet',
    discoverable: false,
    origin: {
      game: 'Hackers',
      year: 1995,
      studio: 'United Artists (film)',
      note: 'Shouted by a teenager on a rooftop, in a film whose technical advisors were genuine phone phreaks and whose visual effects were a city made of filing cabinets. It was mocked for a decade and then quietly adopted, because it turned out to be the only film that got the *culture* right and merely fictionalised the machines.',
    },
  },
  {
    // The id is deliberately unchanged from when this fired on every `ping`:
    // the collection records ids, so relocating the trigger must not take the
    // find off the shelf of anybody who already had it.
    id: 'ping',
    trigger: 'ping 127.0.0.1',
    aliases: ['ping localhost', 'ping ::1'],
    title: 'the reply from nowhere',
    summary: 'Four echo requests to the one address nothing else can reach. Five replies come back.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'ping',
      year: 1983,
      studio: 'Mike Muuss',
      note: 'Written in a single evening to debug a misbehaving network, and named for sonar — the author described it as measuring the time for an echo to come back off something you cannot see. He died in 2000. The program is still on every machine on earth, still doing exactly the one thing. Pointing it at 127.0.0.1 is the oldest ritual in networking: the address means *this machine*, so a reply proves only that you are alive and asking.',
    },
  },
  {
    id: 'ping-one-one',
    trigger: 'ping 1.1.1.1',
    title: 'the address nobody could use',
    summary: 'A resolver sitting on top of two decades of the internet\'s undelivered mail.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'Cloudflare / APNIC 1.1.1.1',
      year: 2018,
      studio: 'Cloudflare with APNIC',
      note: 'The most memorable address in IPv4 and, for most of its life, the least usable: it was the default that unconfigured hardware fell back to, so it received a permanent flood of junk from machines all over the world that had never been told anything better. The research arm that held it eventually handed operation to somebody with the capacity to absorb the noise, and the number finally did what its shape always promised.',
    },
  },
  {
    id: 'ping-broadcast',
    trigger: 'ping 255.255.255.255',
    title: 'everyone in the room',
    summary: 'A question put to every machine on the segment at once. Rather more answer than you sent.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'RFC 919',
      year: 1984,
      studio: 'IETF / Jeffrey Mogul',
      note: 'The limited broadcast address: a packet addressed to it goes to every host on the local segment and no further. For about a decade this was also the most efficient way to take a network down from the outside — send one packet, have every machine on the far side reply to somebody else — which is why almost nothing has answered a broadcast ping since the late nineties.',
    },
  },
  {
    id: 'ping-public-dns',
    trigger: 'ping 8.8.8.8',
    title: 'is it me, or is it the internet',
    summary: 'The address everybody types to find out whether the problem is at their end.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'Google Public DNS',
      year: 2009,
      studio: 'Google',
      note: 'A resolver launched with an address chosen to be memorable, and it worked far past its purpose: the number outgrew the service. Most people who type it are not resolving anything — they are asking whether the internet is still out there, because it is the one address they can recall without looking, and it always answers. It is a diagnostic of last resort that works by being famous.',
    },
  },
  {
    id: 'ping-netmask',
    trigger: 'ping 255.255.255.0',
    title: 'a shape, not a place',
    summary: 'You have pinged a netmask. Everybody does this once.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'classful → CIDR addressing',
      year: 1993,
      studio: 'IETF',
      note: 'A netmask answers "how much of this address names the network", and it looks exactly like an address, which is why every single person who learns networking tries to talk to one at least once. The confusion is structural rather than stupid: for a decade the mask was implied by the address itself, and CIDR made it a separate number you had to carry around and think about.',
    },
  },
  {
    id: 'ping-legacy-resolver',
    trigger: 'ping 4.2.2.2',
    title: 'passed around at three in the morning',
    summary: 'The resolver nobody was told to memorise and everybody did.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'GTE / BBN → Level 3 resolvers',
      year: 1996,
      studio: 'GTE Internetworking, later Level 3',
      note: 'Never a public service and never advertised as one — a set of resolvers meant for one network\'s own customers, whose addresses happened to be short enough to remember under pressure. They spread by word of mouth among people fixing things at three in the morning, survived two decades of corporate acquisition, and have outlived most of the companies whose engineers first passed them around.',
    },
  },
  {
    id: 'ping-reloaded',
    trigger: 'ping 10.2.2.2',
    title: 'sixty seconds in the grid',
    summary: 'Somebody already has a session open on this box, and she is in a hurry.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'The Matrix Reloaded',
      year: 2003,
      studio: 'Warner Bros. / the Wachowskis',
      note: 'For about four seconds the film shows a real screen: an nmap scan against 10.2.2.2, an SSH version old enough to be vulnerable to a genuine 2001 exploit, and a root shell. It is the first time a mainstream film depicted the actual sequence rather than a spinning cube, and it is still the scene people from this field cite when asked whether any of it was ever done right.',
    },
  },
  {
    id: 'ping-the-router',
    trigger: 'ping 192.168.1.1',
    title: 'behind a coat, in a hallway',
    summary: 'It is up. It is always up. admin / admin.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'consumer NAT routers',
      year: 1999,
      studio: 'Linksys, and then everybody',
      note: 'Not a standard, just a default that every manufacturer copied from every other manufacturer until it became one. It is probably the most-typed address in history outside of loopback, entered into browser bars by people who have no idea what an address is, following instructions read aloud over the phone by a support line in another country.',
    },
  },
  {
    id: 'ping-link-local',
    trigger: 'ping 169.254.0.1',
    title: 'announced to an empty room',
    summary: 'The address a machine gives itself when it asks who it is and nothing answers.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'RFC 3927 (link-local autoconfiguration)',
      year: 2005,
      studio: 'IETF',
      note: 'When a machine asks the network for an address and gets silence, it picks one out of this range at random, shouts it at the segment to check nobody objects, and proceeds. To a user it looks like a broken connection; to the machine it is a complete and successful negotiation with nobody. It is the most human thing in the whole protocol stack.',
    },
  },
  {
    id: 'ping-all-hosts',
    trigger: 'ping 224.0.0.1',
    title: 'everybody is required to be listening',
    summary: 'The all-hosts group. One of them answered. It was yours.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'RFC 1112 (host extensions for IP multicasting)',
      year: 1989,
      studio: 'IETF / Steve Deering',
      note: 'Every machine that speaks multicast at all is obliged to join this group permanently and can never leave it. The idea underneath — send once, let the network work out who wanted it — was designed for a future of broadcast video that mostly never arrived on the public internet, so the group sits there, universally subscribed and almost never addressed.',
    },
  },
  {
    id: 'ping-test-net',
    trigger: 'ping 192.0.2.1',
    title: 'reserved so documentation can lie safely',
    summary: 'Nothing is permitted to exist here, by written agreement. Something replied.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'RFC 5737 (TEST-NET-1)',
      year: 2010,
      studio: 'IETF',
      note: 'Three ranges set aside purely so that manuals, examples and screenshots can print an address without accidentally naming somebody\'s real machine — a formal agreement that these numbers will stay fictional forever. Before they existed, textbook examples routinely sent readers\' traffic at whoever genuinely held the address the author had made up.',
    },
  },
  {
    id: 'ping-eleet',
    trigger: 'ping 31.3.3.7',
    title: 'an alphabet for a machine that only had numbers',
    summary: 'One reply, thirteen point three seven milliseconds, zero loss.',
    cue: 'ping_stream',
    discoverable: false,
    origin: {
      game: 'leetspeak',
      year: 1980,
      studio: 'bulletin board systems',
      note: 'Invented on boards where certain words got you filtered, so people wrote them in digits instead and the substitution outlived the filters by forty years. It survives now as pure signalling — nobody needs it, and typing it is a way of saying you know where all of this came from. 1337 itself is just "elite" run through the same trick.',
    },
  },
  {
    id: 'konami-word',
    trigger: 'konami',
    title: 'thirty lives',
    summary: 'An arcade moment. The real hook wants the sequence, not the word.',
    cue: 'one_up',
    discoverable: true,
    origin: {
      game: 'Gradius',
      year: 1985,
      studio: 'Konami',
      note: 'The word is not the code and never was, which is the joke this shell has been telling since it shipped. Typing the name of the sequence at a terminal is like saying "abracadabra" instead of doing the trick — and getting the rabbit anyway, out of pity.',
    },
  },
  {
    id: 'exit',
    trigger: 'exit',
    aliases: ['logout', 'quit'],
    title: 'there is no logout',
    summary: 'Every window quietly loses its way out, then gets it back.',
    cue: 'no_exit',
    discoverable: true,
    origin: {
      game: 'Zork',
      year: 1977,
      studio: 'Infocom / MIT',
      note: 'Text adventures taught a generation that the parser decides what is possible, not you. Refusing to let a player leave is the oldest way a program has of pointing out who is actually in charge of the conversation — and the polite version, which this is, gives it straight back.',
    },
  },
  {
    id: 'neofetch',
    trigger: 'neofetch',
    title: 'show me the system',
    summary: 'The spec sheet scans in, and the gateway draws its own mark instead of a logo.',
    cue: 'scan_in',
    discoverable: true,
    origin: {
      game: 'neofetch',
      year: 2015,
      studio: 'Dylan Araps',
      note: 'A program whose entire function is to make a screenshot of your desktop worth posting. It computes nothing you did not already know and has been installed millions of times, which makes it one of the most honest pieces of software ever written: it admits its only output is a picture of yourself.',
    },
  },
  {
    id: 'man',
    trigger: 'man',
    title: 'read the source',
    summary: 'A wall of source scrolls behind the whole desktop while it tells you to go and read it.',
    cue: 'source_wall',
    discoverable: true,
    origin: {
      game: 'RTFM',
      year: 1979,
      studio: 'Unix folklore',
      note: 'The manual pages predate almost everything else on the machine, and the culture around them predates politeness. "Use the source" was the reply you got when the manual did not cover it, which was often — and it was not entirely unkind, because at the time the source was genuinely the better document.',
    },
  },
  {
    id: 'uptime',
    trigger: 'uptime',
    title: 'since before you owned it',
    summary: 'Ask late enough into a run and the answer stops being about your session.',
    discoverable: true,
    origin: {
      game: 'uptime',
      year: 1975,
      studio: 'Unix',
      note: 'Long uptime used to be a boast — machines that had not been rebooted in years, nursed by administrators who took it personally. Then it became an embarrassment, because a box that has not rebooted in years has not been patched in years either. The same number, read as pride and then as negligence.',
    },
  },

  // ── new: the small hardware and shell gags ────────────────────────────────
  {
    id: 'degauss',
    trigger: 'degauss',
    title: 'the coil',
    summary: 'The tube demagnetises: a colour ripple, a lurch of geometry, and a thunk.',
    cue: 'degauss',
    discoverable: true,
    response: [
      'DEGAUSS COIL — 6.3V, 0.4s',
      '',
      'the picture will wobble. that is the point. there is a',
      'copper loop around the front of this tube and it is about',
      'to shout at the shadow mask.',
    ],
    origin: {
      game: 'CRT monitors',
      year: 1950,
      studio: 'the television industry',
      note: 'A coil around the front of the tube, pulsed to scramble any magnetic field that has crept into the shadow mask. Pressing the button did nothing useful ninety-nine times out of a hundred, and everybody pressed it anyway, because the *thunk* and the wobble were the most physically satisfying feedback any computer ever gave.',
    },
  },
  {
    id: 'hunter2',
    trigger: 'hunter2',
    title: 'the password',
    summary: 'It comes back as asterisks. So does everything else you type for a while.',
    cue: 'asterisks',
    discoverable: false,
    response: [
      '*******',
      '',
      "that's weird, all i see is asterisks.",
    ],
    origin: {
      game: 'bash.org #244321',
      year: 2001,
      studio: 'IRC',
      note: 'Two people on IRC, one of whom believes his client is masking his password for everyone. It is the most quoted chat log ever recorded, and it works because the mistake is completely reasonable: every login box he had ever seen did exactly that, so why would the chat window be different.',
    },
  },
  {
    id: 'sl',
    trigger: 'sl',
    title: 'the punishment',
    summary: 'A steam locomotive crosses the entire desktop, over everything you have open.',
    cue: 'locomotive',
    discoverable: true,
    response: [
      'departing.',
      '',
      'you meant `ls`. the train does not care what you meant.',
    ],
    origin: {
      game: 'sl',
      year: 1993,
      studio: 'Toyoda Masashi',
      note: 'Written to punish the author for mistyping `ls`, and it cannot be interrupted — that was the design. The joke is a piece of behavioural conditioning that failed completely: nobody learned to type better, everybody installed it on purpose, and it is now packaged by every major distribution as a tool.',
    },
  },
  {
    id: 'dev-urandom',
    trigger: 'cat /dev/urandom',
    aliases: ['cat /dev/random'],
    title: 'the mistake',
    summary: 'The terminal floods, the picture shakes, and the tube starts complaining.',
    cue: 'urandom',
    discoverable: false,
    origin: {
      game: '/dev/urandom',
      year: 1994,
      studio: 'Theodore Ts\'o',
      note: 'A file that is not a file, containing an endless stream of entropy harvested from the machine\'s own uncertainty — key timings, disk latency, interrupt jitter. Reading it into a terminal is the traditional way to discover that your terminal will faithfully attempt to render any byte you hand it, including the ones that reprogram it.',
    },
  },
  {
    id: 'plugh',
    trigger: 'plugh',
    aliases: ['plover', 'grue'],
    title: 'it is pitch black',
    summary: 'The room actually goes dark. Type into the dark and something eats the command.',
    cue: 'pitch_black',
    discoverable: false,
    response: [
      'It is pitch black. You are likely to be eaten by a grue.',
      '',
      '> _',
    ],
    origin: {
      game: 'Zork',
      year: 1977,
      studio: 'Infocom / MIT',
      note: 'The grue was invented as an excuse — the authors needed a reason you could not wander the dark parts of the map, and a monster nobody has ever seen was cheaper than lighting the rooms. It became the most famous creature in interactive fiction by never once appearing on screen.',
    },
  },
  {
    id: 'defrag',
    trigger: 'defrag',
    title: 'the grid',
    summary: 'A defragmenter runs across the desktop and finishes at zero per cent.',
    cue: 'defrag',
    discoverable: true,
    response: [
      'ANALYSING DRIVE 0…',
      '',
      'you do not have a spinning disk. you have never had a',
      'spinning disk. sit and watch the blocks anyway.',
    ],
    origin: {
      game: 'Defrag',
      year: 1993,
      studio: 'Microsoft / Symantec',
      note: 'A maintenance tool that became entertainment. Fragmentation was real and the tool was useful, but the reason a generation remembers it is the animated grid of coloured blocks shuffling toward order for forty minutes — the first widely-seen visualisation of a computer doing something, and still one of the most soothing.',
    },
  },
  {
    id: 'tempest',
    trigger: 'tempest',
    aliases: ['van eck', 'van eck phreaking'],
    title: 'the leak',
    summary: 'A second, fainter copy of your screen renders beside it — and the HUD counts one observer too many.',
    cue: 'em_leak',
    discoverable: false,
    response: [
      'EM SIGNATURE — 31.5 kHz horizontal, 60 Hz vertical',
      '',
      'your monitor is a radio transmitter. it always was.',
      'somebody in a van outside is reading this line with you.',
    ],
    origin: {
      game: 'TEMPEST',
      year: 1985,
      studio: 'Wim van Eck',
      note: 'A Dutch researcher demonstrated on television that the contents of a computer screen could be reconstructed from the radiation it leaked, using equipment from a hobby shop. Governments had known and classified this for decades; he published it, and shielded rooms stopped being a secret and started being a product.',
    },
  },
  {
    id: 'tron',
    trigger: 'tron',
    aliases: ['end of line'],
    title: 'the grid wakes up',
    summary: 'The desktop lattice tilts into perspective and your windows start leaving light trails.',
    cue: 'grid_tilt',
    discoverable: false,
    response: [
      'END OF LINE.',
      '',
      'the lattice under your windows has been drawn in',
      'perspective this whole time. it was just lying flat.',
    ],
    origin: {
      game: 'Tron',
      year: 1982,
      studio: 'Walt Disney Productions (film)',
      note: 'Disqualified from a visual-effects award because the academy considered using a computer to be cheating. Fifteen minutes of true computer imagery, hand-composited with backlit animation for everything else — and it invented the visual language every film about the inside of a machine has borrowed since, including the ones that mock it.',
    },
  },
  {
    id: 'nuke',
    trigger: 'nuke',
    aliases: ['wargames', 'global thermonuclear war'],
    title: 'the only winning move',
    summary: 'Trajectories are drawn across your own network. Every simulation ends the same way.',
    cue: 'thermonuclear',
    discoverable: false,
    response: [
      'LIST GAMES',
      '',
      '  CHESS   POKER   FIGHTER COMBAT   DESERT WARFARE',
      '  THEATREWIDE BIOTOXIC AND CHEMICAL WARFARE',
      '  GLOBAL THERMONUCLEAR WAR',
      '',
      'the machine will play the last one against itself until it',
      'works out what you already know.',
    ],
    origin: {
      game: 'WarGames',
      year: 1983,
      studio: 'MGM/UA (film)',
      note: 'The film that made war-dialling a household concept and led, by a short and well-documented path, to the first American computer-crime legislation. A president watched it, asked whether it could really happen, and was told after some delay that the problem was worse than the film suggested.',
    },
  },
  {
    id: 'atdt',
    trigger: 'atdt',
    aliases: ['dial', 'carrier', 'atdt1'],
    title: 'the handshake',
    summary: 'The dial sequence plays back with the carrier tones drawn on a scope.',
    cue: 'handshake',
    discoverable: false,
    response: [
      'ATDT — dialling.',
      '',
      'listen to it. everything after the whistle is two machines',
      'agreeing how badly they are allowed to lie to each other.',
    ],
    origin: {
      game: 'Hayes command set',
      year: 1981,
      studio: 'Hayes Microcomputer Products',
      note: 'AT for attention, D for dial, T for tone. A tiny grammar for talking to a modem that every manufacturer copied so thoroughly it outlived the company that invented it. The handshake noise is not decoration: it is two modems negotiating, out loud, in a language you can hear but not follow.',
    },
  },
  {
    id: 'elbereth',
    trigger: 'elbereth',
    title: 'the ward',
    summary: 'Engraved in the dust. The next thing that comes for you does not.',
    discoverable: false,
    response: [
      'You write in the dust with your fingertip.',
      '',
      'ELBERETH',
      '',
      'most things will not step over it. one of them, at least,',
      'will decide tonight is not the night.',
    ],
    origin: {
      game: 'NetHack',
      year: 1987,
      studio: 'The NetHack DevTeam',
      note: 'A word borrowed from a fantasy novel, scratched into the floor, that makes most monsters refuse to approach. It is the single most argued-about mechanic in a game that has been in continuous development for nearly forty years, and every attempt to nerf it has produced a schism.',
    },
  },
  {
    id: 'top',
    trigger: 'top',
    aliases: ['htop', 'ps aux'],
    title: 'what is running',
    summary: 'A live process table. Something near the bottom is not yours.',
    cue: 'procmon',
    discoverable: true,
    origin: {
      game: 'top',
      year: 1984,
      studio: 'William LeFebvre',
      note: 'The first program most administrators open and the last thing they trust. It answers "what is this machine doing" with a table that updates faster than you can read it, which means the honest answer is usually "something I have not noticed yet".',
    },
  },
  {
    id: 'whois-phantom',
    trigger: 'whois phantom',
    aliases: ['whois gw-0001', 'finger phantom'],
    title: 'the record',
    summary: 'The machine answers this one itself, slowly, and will not be hurried.',
    cue: 'whois_takeover',
    discoverable: false,
    origin: {
      game: 'whois',
      year: 1982,
      studio: 'Elizabeth Feinler / SRI',
      note: 'The original directory of everyone on the network, maintained by hand at a research institute by a team who answered the phone when you needed an address. It was a printed book before it was a protocol, and for a while it genuinely listed every person connected to the internet.',
    },
  },
  {
    id: 'cowsay',
    trigger: 'cowsay',
    title: 'the cow',
    summary: 'A cow says whatever you tell it. Mention levels and it gets defensive.',
    discoverable: true,
    origin: {
      game: 'cowsay',
      year: 1999,
      studio: 'Tony Monroe',
      note: 'A program that draws a cow with a speech bubble, written in Perl, packaged by every serious operating system on earth. It has been used in production deployment pipelines, university lectures and at least one aviation incident report — the most successful useless program ever distributed.',
    },
  },
  {
    id: 'coffee',
    trigger: 'coffee',
    aliases: ['brew', 'brew coffee'],
    title: 'short and stout',
    summary: 'The gateway declines, on protocol grounds.',
    discoverable: true,
    response: [
      'HTTP/1.1 418 I\'m a teapot',
      'Content-Length: 0',
      '',
      'this gateway is a teapot. the request cannot be brewed.',
    ],
    origin: {
      game: 'HTCPCP',
      year: 1998,
      studio: 'IETF (RFC 2324)',
      note: 'An April Fools\' specification for controlling coffee pots over the network, which defined an error code for the case where the pot is in fact a teapot. Twenty years later a genuine proposal to remove it from server software was defeated by public objection, so the joke is now, functionally, a standard.',
    },
  },
  {
    id: 'fortune',
    trigger: 'fortune',
    title: 'the cookie',
    summary: 'A line from somebody who was on this wire before you.',
    discoverable: true,
    origin: {
      game: 'fortune',
      year: 1979,
      studio: 'Ken Arnold',
      note: 'A program that prints a random epigram, traditionally run at login so that every session began with a stranger\'s sentence. Its data files became an accidental archive of what programmers found funny across four decades, and reading them in order is a surprisingly complete cultural history.',
    },
  },
];

/** Lookup by id — the collection tab and the store both need it. */
export function shellEggById(id: string): ShellEggDef | undefined {
  return SHELL_EGGS.find((e) => e.id === id);
}

/**
 * Fortune lines, drawn from this wire rather than a generic quote pool. The
 * point of `fortune` was always that the sentence came from somebody else.
 */
export const FORTUNES: readonly string[] = [
  'A bounce route you love is a bounce route they have already mapped.',
  'The trace is not chasing you. It is chasing the last place you stood.',
  'Nobody has ever been caught reading. They get caught taking.',
  'Every door you open, somebody opened first and left open for you.',
  'The best log is the one that was never written. The second best is deleted.',
  'A tool you cannot afford to lose is a tool you should not be carrying.',
  'Scrub the near hops first. The far ones can wait; they always could.',
  'You will remember the job you bailed on. You will not remember the payout.',
  'The gateway was stolen. Keep it that way.',
  'Heat is a memory the world has of you, and it forgets slowly.',
  'If a host looks easy, you have not found the part that is watching.',
  'Somebody is on this wire right now doing exactly what you are doing.',
];

/** Cow art for `cowsay`. Kept beside the catalog because it is content. */
export function cowsay(text: string): string[] {
  const said = text.trim() || 'moo';
  const bar = '_'.repeat(said.length + 2);
  const under = '-'.repeat(said.length + 2);
  return [
    ` ${bar}`,
    `< ${said} >`,
    ` ${under}`,
    '        \\   ^__^',
    '         \\  (oo)\\_______',
    '            (__)\\       )\\/\\',
    '                ||----w |',
    '                ||     ||',
  ];
}
