/** cloud-sync — the two signals between the data layer, the sync engine and open screens. */

const channel = () => {
  const listeners = new Set();
  return [
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    (payload) => listeners.forEach((listener) => listener(payload)),
  ];
};

/** A change made on this phone that the cloud copy should receive. */
export const [onLocalChange, emitLocalChange] = channel();
/** A sync changed local data; payload `{ deletedActiveId }`. */
export const [onDataChanged, emitDataChanged] = channel();
