/** DEV-000252: the product is "WaitAsk" everywhere, also where an old record still stores "PauseAsk" (display only). */
export const brandName = (name: string) => name.replace(/pause[\s-]?ask/gi, "WaitAsk");
