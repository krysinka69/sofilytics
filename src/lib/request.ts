/** How the pages reach their data. The view-only copy in online/ swaps this file for one that answers in the browser. */
export const request = (url: string, init?: RequestInit): Promise<Response> => fetch(url, init);
