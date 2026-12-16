// Prints what JAWS says, through its Remote Command Server (W3C AT Driver), for N seconds.
// node tools/at-driver-listen.mjs [seconds] [port]
const [secs = 60, port = 9002] = process.argv.slice(2).map(Number);
const ws = new WebSocket(`ws://127.0.0.1:${port}/session`);
const t0 = Date.now();
const log = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}  ${s}`);
ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'session.new', params: { capabilities: {} } }));
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === 'interaction.capturedOutput') log(`JAWS: ${m.params.data}`);
  else log(`<- ${data}`);
};
ws.onerror = (e) => log(`error: ${e.message ?? e}`);
ws.onclose = () => log('closed');
setTimeout(() => { ws.close(); process.exit(0); }, secs * 1000);
