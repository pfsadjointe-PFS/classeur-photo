/*
 * Petit générateur de fichiers Excel (.xlsx), sans librairie externe. Couleurs PFS :
 *   titres vert forêt #1A5C2A, en-têtes brun foncé #6B3A1C (texte blanc),
 *   rangs pairs vert clair #EAF2EB, rangs impairs brun clair #F5EDE4.
 *
 * Utilisation :
 *   const octets = classeur([{ nom: 'Résumé', largeurs: [20, 10], lignes: [
 *     { titre: 'Accord' }, { entete: ['Essence', '%'] }, { valeurs: ['Plaine', 0.9], formats: ['', 'pct'] }, {} ] }]);
 * Formats : '' (général), 'entier', 'decimal', 'pct'. Une ligne {} est vide.
 */

const FMT = { '': 0, entier: 1, decimal: 2, pct: 9 };   // formats numériques intégrés d'Excel
const IDX_FMT = { '': 0, entier: 1, decimal: 2, pct: 3 };
const xml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const col = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF1A5C2A"/><name val="Calibri"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF6B3A1C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF2EB"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF5EDE4"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
${[3, 4].map(f => Object.values(FMT).map(n => `<xf numFmtId="${n}" fontId="0" fillId="${f}" borderId="0" xfId="0" applyFill="1" applyNumberFormat="1"/>`).join('\n')).join('\n')}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function feuille({ lignes, largeurs = [], filtre = null }) {
  let r = 0, parite = 0, ligneEntete = 0, nbCol = 0;
  const rows = lignes.map(l => {
    r++;
    let cells = [];
    const cell = (c, v, s) => {
      if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return s ? `<c r="${col(c)}${r}" s="${s}"/>` : '';
      return typeof v === 'number' ? `<c r="${col(c)}${r}" s="${s}"><v>${v}</v></c>`
        : `<c r="${col(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    };
    if (l.titre != null) cells = [cell(0, l.titre, 2)];
    else if (l.entete) { cells = l.entete.map((v, c) => cell(c, v, 1)); parite = 0; ligneEntete = r; nbCol = Math.max(nbCol, l.entete.length); }
    else if (l.valeurs) {
      parite++;
      const base = 3 + (parite % 2 === 0 ? 0 : 4);   // pairs : vert clair ; impairs : brun clair
      cells = l.valeurs.map((v, c) => cell(c, v, base + IDX_FMT[(l.formats || [])[c] || '']));
    }
    return `<row r="${r}">${cells.join('')}</row>`;
  });
  const cols = largeurs.length ? `<cols>${largeurs.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const af = filtre && ligneEntete && r > ligneEntete ? `<autoFilter ref="A${ligneEntete}:${col(nbCol - 1)}${r}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${cols}<sheetData>${rows.join('')}</sheetData>${af}</worksheet>`;
}

const nomFeuille = (s, i) => (String(s).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Feuille' + (i + 1));

/** Construit le fichier. Renvoie un Uint8Array (contenu du .xlsx). */
export function classeur(feuilles) {
  const fichiers = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${feuilles.map((f, i) => `<sheet name="${xml(nomFeuille(f.nom, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${feuilles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
  };
  feuilles.forEach((f, i) => { fichiers[`xl/worksheets/sheet${i + 1}.xml`] = feuille(f); });
  return zip(fichiers);
}

/* ---- ZIP sans compression (suffisant et compris par Excel) ---- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

function zip(fichiers) {
  const enc = new TextEncoder(), parts = [], central = [];
  let pos = 0;
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const n = enc.encode(nom), d = enc.encode(contenu), crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true);
    h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true); c.setUint32(42, pos, true);
    parts.push(new Uint8Array(h.buffer), n, d); central.push(new Uint8Array(c.buffer), n);
    pos += 30 + n.length + d.length;
  }
  const tailleCentrale = central.reduce((s, b) => s + b.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  const nb = Object.keys(fichiers).length;
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, nb, true); fin.setUint16(10, nb, true);
  fin.setUint32(12, tailleCentrale, true); fin.setUint32(16, pos, true);
  const tout = [...parts, ...central, new Uint8Array(fin.buffer)];
  const out = new Uint8Array(tout.reduce((s, b) => s + b.length, 0));
  let o = 0; for (const b of tout) { out.set(b, o); o += b.length; }
  return out;
}
