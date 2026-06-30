export function Terminal() {
  return (
    <div className="font-mono text-xs text-primary leading-relaxed">
      <div className="text-muted">PHANTOM NODE OS v0.1</div>
      <div className="text-muted">(c) Black Market Systems, 20XX</div>
      <div className="mt-2">Initializing secure socket...</div>
      <div>Negotiating handshake... OK</div>
      <div>Gateway acquired: <span className="text-accent">gw-0001</span></div>
      <div className="mt-2 text-primary">Connection established.</div>
      <div className="mt-4">
        <span className="text-accent">phantom@gw-0001</span>
        <span className="text-muted"> :~ $ </span>
        <span className="cursor-blink">▌</span>
      </div>
    </div>
  );
}
