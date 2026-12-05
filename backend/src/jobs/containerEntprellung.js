// Meldet einen Container-Ausfall erst, wenn er länger als die Schonfrist unten
// bleibt, und die Rückkehr nur, wenn der Ausfall auch gemeldet wurde.
export const SCHONFRIST_MS = 5 * 60 * 1000;

export function entprelleContainer(ausfaelle, vorher, containers, jetzt) {
  const crashedContainers = [];
  const restartedContainers = [];
  const vorhanden = new Set();

  for (const c of containers) {
    vorhanden.add(c.id);
    const ausfall = ausfaelle.get(c.id);
    if (c.state === 'running') {
      if (ausfall?.gemeldet) restartedContainers.push(c);
      ausfaelle.delete(c.id);
    } else if (!ausfall) {
      if (vorher.get(c.id) === 'running') ausfaelle.set(c.id, { seit: jetzt, gemeldet: false });
    } else if (!ausfall.gemeldet && jetzt - ausfall.seit >= SCHONFRIST_MS) {
      ausfall.gemeldet = true;
      crashedContainers.push(c);
    }
  }
  // Entfernte Container (z. B. beim Neubau ersetzt) vergessen.
  for (const id of ausfaelle.keys()) if (!vorhanden.has(id)) ausfaelle.delete(id);

  return { crashedContainers, restartedContainers };
}
