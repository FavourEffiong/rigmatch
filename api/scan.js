export default function handler(_req, res) {
  res.status(501).json({
    ok: false,
    error: 'A full hardware read only runs in the local RigMatch app on your Windows PC.',
  });
}
