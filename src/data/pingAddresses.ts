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
];
