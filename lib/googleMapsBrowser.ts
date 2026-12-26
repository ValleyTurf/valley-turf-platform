// Loads Google's map code in the browser, once per page visit. Shared by
// Measure yard and Map Rankings. The key only works on this site.
let loading: Promise<unknown> | null = null;

type WithMaps = Window & { google?: { maps?: { Map?: unknown } } };

export function loadGoogleMaps<T>(key: string): Promise<T> {
  const ready = () => (window as WithMaps).google?.maps;
  if (ready()?.Map) return Promise.resolve(ready() as T);

  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly`;
    script.async = true;
    script.onload = () => {
      if (ready()?.Map) resolve(ready());
      else reject(new Error("Google Maps did not load."));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Could not load Google Maps. Check the API key."));
    };
    document.head.appendChild(script);
  }).catch((error) => {
    // Let the next try start over.
    loading = null;
    throw error;
  });
  return loading as Promise<T>;
}
