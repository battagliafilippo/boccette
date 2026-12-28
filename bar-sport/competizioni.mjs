// Gli ID identificano i partecipanti (umani o CPU) per tutta la sessione.
// Il turno e gli abbinamenti si ricavano dai risultati anche dopo una ripresa.
export function crea(formato, ids) {
  if (!["amici", "girone", "eliminazione"].includes(formato))
    throw new TypeError("Formato sconosciuto");
  if (!Array.isArray(ids) || ids.length < 2)
    throw new RangeError("Servono almeno due partecipanti");
  if (formato === "amici" && (ids.length < 3 || ids.length > 8))
    throw new RangeError("Servono da 3 a 8 amici");
  if ([...ids].some(id => typeof id !== "string" || !id.trim() || id.trim() !== id)
      || new Set(ids).size !== ids.length)
    throw new TypeError("Servono ID validi e distinti");
  return { formato, ids: [...ids], risultati: [] };
}

function* calendario(formato, lista) {
  let id = 0;
  const incontro = (turno, a, b) => ({ id: ++id, turno, a, b });
  if (formato === "amici") {
    let titolare = lista.shift();
    for (let turno = 1; ; turno++) {
      const sfidante = lista.shift();
      const vincitore = yield incontro(turno, titolare, sfidante);
      lista.push(vincitore === titolare ? sfidante : titolare);
      titolare = vincitore;
    }
  }
  if (formato === "girone") {
    // Metodo del cerchio. Un posto vuoto dà un riposo a testa.
    if (lista.length % 2) lista.push(null);
    for (let turno = 1; turno < lista.length; turno++) {
      for (let i = 0; i < lista.length / 2; i++) {
        const a = lista[i], b = lista[lista.length - 1 - i];
        if (a && b) yield incontro(turno, a, b);
      }
      lista.splice(1, 0, lista.pop());
    }
    return;
  }
  // Le esenzioni iniziali spettano ai primi iscritti. Nessuna vittoria fittizia.
  for (let turno = 1; lista.length > 1; turno++) {
    const esenti = 2 ** Math.ceil(Math.log2(lista.length)) - lista.length;
    const qualificati = lista.slice(0, esenti);
    for (let i = esenti; i < lista.length; i += 2)
      qualificati.push(yield incontro(turno, lista[i], lista[i + 1]));
    lista = qualificati;
  }
}

function verifica(partita, esito) {
  if (!partita) throw new RangeError("Torneo concluso");
  const { id, a, b } = partita;
  if (esito?.id !== id) throw new RangeError("Incontro fuori sequenza");
  const { vincitore, puntiA, puntiB } = esito;
  if (vincitore !== a && vincitore !== b) throw new RangeError("Vincitore non in campo");
  if (puntiA === undefined && puntiB === undefined) return { ...partita, vincitore };
  if (![puntiA, puntiB].every(p => Number.isSafeInteger(p) && p >= 0)
      || puntiA === puntiB || (puntiA > puntiB) !== (vincitore === a))
    throw new RangeError("Punteggio incompatibile con il risultato");
  return { ...partita, vincitore, puntiA, puntiB };
}

function riprendi({ formato, ids, risultati }) {
  const stato = crea(formato, ids);
  if (!Array.isArray(risultati)) throw new TypeError("Risultati mancanti");
  const incontri = calendario(formato, [...ids]);
  let partita = incontri.next().value;
  for (const esito of risultati) {
    const valido = verifica(partita, esito);
    if (esito.a !== valido.a || esito.b !== valido.b || esito.turno !== valido.turno)
      throw new RangeError("Incontro salvato incoerente");
    stato.risultati.push(valido);
    partita = incontri.next(valido.vincitore).value;
  }
  return { stato, partita: partita ?? null };
}

export function prossima(stato) {
  return riprendi(stato).partita;
}

export function registra(stato, esito) {
  const copia = riprendi(stato);
  copia.stato.risultati.push(verifica(copia.partita, esito));
  return copia.stato;
}

export function classifica(stato) {
  const { ids, formato, risultati } = riprendi(stato).stato;
  const righe = new Map(ids.map(id => [id, { id, giocate: 0, vittorie: 0, sconfitte: 0 }]));
  const uscita = new Map();
  for (const { a, b, vincitore, turno } of risultati) {
    const sconfitto = vincitore === a ? b : a;
    righe.get(a).giocate++;
    righe.get(b).giocate++;
    righe.get(vincitore).vittorie++;
    righe.get(sconfitto).sconfitte++;
    uscita.set(sconfitto, turno);
  }
  // Pari merito a parità di vittorie oppure di turno di eliminazione.
  const valore = riga => formato === "eliminazione"
    ? (uscita.get(riga.id) ?? risultati.length + 1) : riga.vittorie;
  const ordine = [...righe.values()].sort((a, b) => valore(b) - valore(a));
  ordine.forEach((riga, i) => {
    riga.posizione = i && valore(riga) === valore(ordine[i - 1]) ? ordine[i - 1].posizione : i + 1;
  });
  return ordine;
}
