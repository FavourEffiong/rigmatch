export default function handler(_req, res) {
  res.status(501).json({
    ok: false,
    error: 'A full hardware read runs in the RigMatch Windows app on this PC. A website cannot read the processor, memory, or disk.',
  });
}
