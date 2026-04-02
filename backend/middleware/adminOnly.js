module.exports = function adminOnly(req, res, next) {
  if (!process.env.ADMIN_CLERK_USER_ID) return res.status(403).json({ error: 'Forbidden' });
  if (req.user?.clerk_user_id !== process.env.ADMIN_CLERK_USER_ID)
    return res.status(403).json({ error: 'Forbidden' });
  next();
};
