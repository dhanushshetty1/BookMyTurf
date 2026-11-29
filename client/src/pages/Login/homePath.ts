/** Where each kind of account lands after signing in. */
export const homePathFor = (role: string) => {
  if (role === 'OWNER') return '/owner';
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return '/admin';
  return '/dashboard';
};
