// Role gate. Must run AFTER authGuard (it reads req.user).
// 403 when the logged-in role is not in the allowed list.
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Forbidden. You do not have access to this resource.' });
    }
    return next();
  };
}

module.exports = authorize;
