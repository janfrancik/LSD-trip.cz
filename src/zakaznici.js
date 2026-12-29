// src/zakaznici.js
//
// Zákazník společný pro přihlášky i poukazy.

/**
 * Najde zákazníka podle e-mailu, nebo ho založí.
 *
 * Anonymizovaný zákazník se znovu nepoužije - e-mail už u něj není, takže
 * se nenajde a vznikne nový řádek. To je správně: anonymizace má minulost
 * odstřihnout, ne ji po příští přihlášce zase spojit.
 *
 * Bez e-mailu (prodej na místě) vznikne vždy nový zákazník: podle jména se
 * dva různí lidé rozlišit nedají.
 */
export async function najdiNeboZalozZakaznika(spojeni, kontakt) {
  const [rows] = await spojeni.query(
    'SELECT * FROM zakaznici WHERE email = ? AND smazano_at IS NULL LIMIT 1',
    [kontakt.email ?? null]
  );

  if (rows[0]) {
    // Novější údaje přepíšou starší, prázdné nepřepíšou nic.
    await spojeni.query(
      `UPDATE zakaznici
          SET jmeno = ?,
              telefon = COALESCE(?, telefon),
              mesto = COALESCE(?, mesto),
              gdpr_souhlas_at = COALESCE(gdpr_souhlas_at, NOW())
        WHERE id = ?`,
      [kontakt.jmeno, kontakt.telefon ?? null, kontakt.mesto ?? null, rows[0].id]
    );
    return rows[0].id;
  }

  const [vysledek] = await spojeni.query(
    `INSERT INTO zakaznici (email, jmeno, telefon, mesto, gdpr_souhlas_at)
     VALUES (?, ?, ?, ?, NOW())`,
    [kontakt.email ?? null, kontakt.jmeno, kontakt.telefon ?? null, kontakt.mesto ?? null]
  );
  return vysledek.insertId;
}
