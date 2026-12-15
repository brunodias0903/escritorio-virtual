/** Só solicita permissão quando a ação de ativação é chamada pelo usuário. */
export const resolvePushPermission = (
  current: NotificationPermission,
  requestPermission: () => Promise<NotificationPermission>,
): Promise<NotificationPermission> =>
  current === 'default' ? requestPermission() : Promise.resolve(current);
