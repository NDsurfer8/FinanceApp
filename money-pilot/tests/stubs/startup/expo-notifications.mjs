// expo-notifications, for tests/regressionsStartupCoverage: scheduled notifications kept in memory.
export const scheduled = [];
export const SchedulableTriggerInputTypes = { DATE: "date", DAILY: "daily", WEEKLY: "weekly", TIME_INTERVAL: "timeInterval", CALENDAR: "calendar" };
export const AndroidImportance = { MAX: 5, HIGH: 4, DEFAULT: 3, LOW: 2, MIN: 1 };
export const scheduleNotificationAsync = async (request) => { const id = request.identifier || `n${scheduled.length}`; scheduled.push({ ...request, identifier: id }); return id; };
export const getAllScheduledNotificationsAsync = async () => scheduled.map((s) => ({ identifier: s.identifier, content: s.content, trigger: s.trigger }));
export const cancelScheduledNotificationAsync = async (id) => { const i = scheduled.findIndex((s) => s.identifier === id); if (i >= 0) scheduled.splice(i, 1); };
export const cancelAllScheduledNotificationsAsync = async () => { scheduled.length = 0; };
export const getPermissionsAsync = async () => ({ status: "granted", granted: true });
export const requestPermissionsAsync = async () => ({ status: "granted", granted: true });
export const setNotificationHandler = () => {};
export const setNotificationChannelAsync = async () => {};
export const addNotificationReceivedListener = () => ({ remove() {} });
export const addNotificationResponseReceivedListener = () => ({ remove() {} });
export const getExpoPushTokenAsync = async () => ({ data: "test" });
export const setBadgeCountAsync = async () => true;
export const getBadgeCountAsync = async () => 0;
export default { scheduled };
