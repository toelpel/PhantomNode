import type { PingAddressDef } from '../types/pingAddress';

/**
 * Addresses that answer with something other than the truth.
 *
 * The shell's other twenty-six eggs are typed *words*. An address is a
 * different shape of secret: Tab cannot reach it, mashing the keyboard cannot
 * stumble into it, and anybody who knows what these numbers mean knows exactly
 * which ones to try. That is a difficulty curve the word catalog does not have,
 * and it is the reason this second channel exists.
 *
 * Data, not code: adding an address is one entry here plus one entry in
 * `shellEggs.ts`, and nothing else changes — the same contract `cheats.ts` has
 * held since Phase 5.15.
 *
 * Every address here is RESERVED from the world (`PingEngine.reservedAddresses`
 * feeds the procgen IP generator), so a generated host can never be dealt one
 * and quietly eat the egg. Reserving is cheaper and more honest than detecting
 * the collision afterwards, and it turns the invariant test into a guard rather
 * than the mechanism.
 */
export const PING_ADDRESSES: readonly PingAddressDef[] = [
  {
    address: '127.0.0.1',
    aliases: ['localhost', '::1'],
    eggId: 'ping',
    // No `reply`: this one quotes a map marker that does not exist until the
    // egg lands, so the shell builds it. See `ghostReply`.
  },
  // 0.0.0.0 is deliberately NOT here. `darknet-void` — the [REDACTED] Node the
  // player can see from their first boot — already holds it, authored years
  // before this catalog existed and for exactly the same joke. The world got
  // there first, so pinging that address reaches a real host, which is the
  // better version anyway. Found by the reservation test, not by reading.
  {
    address: '1.1.1.1',
    eggId: 'ping-one-one',
    reply: [
      '64 bytes from 1.1.1.1: icmp_seq=1 ttl=57  time=6.2 ms',
      '64 bytes from 1.1.1.1: icmp_seq=2 ttl=57  time=5.9 ms',
      '64 bytes from 1.1.1.1: icmp_seq=3 ttl=57  time=6.0 ms',
      '64 bytes from 1.1.1.1: icmp_seq=4 ttl=57  time=5.8 ms',
      '',
      '--- 1.1.1.1 ping statistics ---',
      '4 packets transmitted, 4 received, 0% packet loss',
      '',
      '  for twenty years this address was where the internet put',
      '  everything it could not explain: misconfigured routers,',
      '  factory defaults, packets from software nobody admitted to',
      '  writing. it was unusable because it was too popular.',
      '',
      '  somebody cleaned it out and put a resolver on it. the noise',
      '  is still arriving.',
    ],
  },
  {
    address: '255.255.255.255',
    eggId: 'ping-broadcast',
    reply: [
      '64 bytes from 10.0.0.1: icmp_seq=1 ttl=64',
      '64 bytes from 10.0.0.4: icmp_seq=1 ttl=64  (DUP!)',
      '64 bytes from 10.0.0.9: icmp_seq=1 ttl=64  (DUP!)',
      '64 bytes from 10.0.0.17: icmp_seq=1 ttl=64  (DUP!)',
      '64 bytes from 10.0.0.31: icmp_seq=1 ttl=64  (DUP!)',
      '',
      '--- 255.255.255.255 ping statistics ---',
      '1 packet transmitted, 5 received, +4 duplicates',
      '',
      '  a broadcast is a question put to everyone in the room',
      '  at the same time, and it is rude, which is why almost',
      '  nothing answers one any more.',
      '',
      '  the room is smaller than you were hoping.',
    ],
  },
  {
    address: '255.255.255.0',
    eggId: 'ping-netmask',
    reply: [
      'ping: 255.255.255.0: cannot resolve — that is a shape, not a place',
      '',
      '  0 packets transmitted, 0 received',
      '',
      '  you have pinged a netmask. it is not a machine, it is the',
      '  answer to "how much of this address is the network".',
      '',
      '  everybody does this once. the ones who admit it are the',
      '  ones worth working with.',
    ],
  },
  {
    address: '8.8.8.8',
    eggId: 'ping-public-dns',
    reply: [
      '64 bytes from 8.8.8.8: icmp_seq=1 ttl=118  time=11.9 ms',
      '64 bytes from 8.8.8.8: icmp_seq=2 ttl=118  time=11.4 ms',
      '64 bytes from 8.8.8.8: icmp_seq=3 ttl=118  time=11.6 ms',
      '64 bytes from 8.8.8.8: icmp_seq=4 ttl=118  time=11.5 ms',
      '',
      '--- 8.8.8.8 ping statistics ---',
      '4 packets transmitted, 4 received, 0% packet loss',
      '',
      '  still up.',
      '',
      '  everyone in this line of work has typed it at least once,',
      '  not to reach it, but to find out whether the problem was',
      '  them. it always answers. that is the entire service.',
    ],
  },
  {
    address: '4.2.2.2',
    eggId: 'ping-legacy-resolver',
    reply: [
      '64 bytes from 4.2.2.2: icmp_seq=1 ttl=54  time=19.8 ms',
      '64 bytes from 4.2.2.2: icmp_seq=2 ttl=54  time=19.2 ms',
      '64 bytes from 4.2.2.2: icmp_seq=3 ttl=54  time=19.6 ms',
      '64 bytes from 4.2.2.2: icmp_seq=4 ttl=54  time=19.4 ms',
      '',
      '--- 4.2.2.2 ping statistics ---',
      '4 packets transmitted, 4 received, 0% packet loss',
      '',
      '  nobody was ever told to memorise this one. it got passed',
      '  around at three in the morning by people fixing things',
      '  they were not supposed to be touching, and it stuck.',
      '',
      '  the company that owned it has been bought twice since.',
      '  it still answers.',
    ],
  },
  {
    address: '10.2.2.2',
    eggId: 'ping-reloaded',
    reply: [
      'PORT     STATE  SERVICE',
      '22/tcp   open   ssh',
      '',
      '  ssh-1.99 — crc32 compensation attack detector vulnerable',
      '',
      '64 bytes from 10.2.2.2: icmp_seq=1 ttl=62  time=3.1 ms',
      '',
      '--- 10.2.2.2 ping statistics ---',
      '1 packet transmitted, 1 received',
      '',
      '  somebody already has a session open on this box.',
      '  she is in the power grid, and she has about sixty seconds.',
    ],
  },
  {
    address: '192.168.1.1',
    eggId: 'ping-the-router',
    reply: [
      '64 bytes from 192.168.1.1: icmp_seq=1 ttl=64  time=0.9 ms',
      '64 bytes from 192.168.1.1: icmp_seq=2 ttl=64  time=1.1 ms',
      '64 bytes from 192.168.1.1: icmp_seq=3 ttl=64  time=0.9 ms',
      '64 bytes from 192.168.1.1: icmp_seq=4 ttl=64  time=1.0 ms',
      '',
      '--- 192.168.1.1 ping statistics ---',
      '4 packets transmitted, 4 received, 0% packet loss',
      '',
      '  it is up. it is always up. it is in a hallway somewhere,',
      '  behind a coat, with a sticker on the back naming the',
      '  password of everyone who has ever lived in that flat.',
      '',
      '  admin / admin. it has never been changed. it never is.',
    ],
  },
  {
    address: '169.254.0.1',
    eggId: 'ping-link-local',
    reply: [
      '64 bytes from 169.254.0.1: icmp_seq=1 ttl=64  time=0.2 ms',
      '',
      '--- 169.254.0.1 ping statistics ---',
      '1 packet transmitted, 1 received',
      '',
      '  this is the address a machine gives itself when it asks',
      '  the network who it is and nothing answers.',
      '',
      '  it picks a number, announces it to an empty room, and',
      '  carries on as though the conversation went well.',
    ],
  },
  {
    address: '224.0.0.1',
    eggId: 'ping-all-hosts',
    reply: [
      '64 bytes from 10.0.0.1: icmp_seq=1 ttl=64  time=0.1 ms',
      '',
      '--- 224.0.0.1 ping statistics ---',
      '1 packet transmitted, 1 received',
      '',
      '  the all-hosts group. every machine on this segment is',
      '  required to be listening to it, always, whether or not',
      '  anyone is speaking.',
      '',
      '  one of them answered. it was yours.',
    ],
  },
  {
    address: '192.0.2.1',
    eggId: 'ping-test-net',
    reply: [
      '64 bytes from 192.0.2.1: icmp_seq=1 ttl=51  time=88.2 ms',
      '',
      '--- 192.0.2.1 ping statistics ---',
      '1 packet transmitted, 1 received',
      '',
      '  this address is reserved so that documentation can lie',
      '  safely. it exists to appear in examples. nothing is',
      '  permitted to be here, by written agreement.',
      '',
      '  something replied in 88 milliseconds.',
    ],
  },
  {
    address: '31.3.3.7',
    eggId: 'ping-eleet',
    reply: [
      '64 bytes from 31.3.3.7: icmp_seq=1 ttl=31  time=13.37 ms',
      '',
      '--- 31.3.3.7 ping statistics ---',
      '1 packet transmitted, 1 received',
      '',
      '  1 r3ply, 0 l0ss',
      '',
      '  a whole alphabet, invented so a machine that only',
      '  understood numbers could still be talked down to.',
    ],
  },
];
