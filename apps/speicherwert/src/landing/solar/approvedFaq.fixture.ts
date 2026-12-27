/**
 * Approved copy of the eight FAQ entries of the Solar Intelligence design (Figma export `SolarCopy.ts`,
 * 2026-12-27). Test fixture only: the page renders `faqItems()` (numbers from the model constants); a test
 * asserts that its output equals this approved wording. If a model constant changes, the test fails and the copy
 * needs a review.
 */
export const APPROVED_FAQ: readonly (readonly [string, readonly string[]])[] = [
  ['Lohnt sich ein Batteriespeicher für meine PV-Anlage überhaupt?', [
    'Das hängt von Ihrer Stromerzeugung, Ihrem Verbrauchsverhalten, Ihrem Strompreis und Ihrer Einspeisevergütung ab. SPEICHERWERT berechnet den zusätzlichen finanziellen Nutzen eines Batteriespeichers gegenüber derselben PV-Anlage ohne Speicher. Diesen Nutzen können Sie mit den Kosten des Speichers vergleichen.',
  ]],
  ['Wie viel Geld kann ich mit einem Batteriespeicher sparen?', [
    'Ein Batteriespeicher kann Ihren Strombezug aus dem Netz reduzieren. Von den eingesparten Stromkosten muss jedoch die entgangene Einspeisevergütung abgezogen werden. SPEICHERWERT berechnet daraus den kumulierten finanziellen Nutzen über 10 und 15 Jahre vor Investitionskosten.',
  ]],
  ['5, 10 oder 15 kWh – welche Speichergröße lohnt sich finanziell?', [
    'Ein größerer Batteriespeicher bringt nicht automatisch einen entsprechend höheren finanziellen Nutzen. SPEICHERWERT untersucht 28 Speichergrößen von 3 bis 30 kWh in 1-kWh-Schritten. So können Sie erkennen, welchen zusätzlichen finanziellen Nutzen eine größere Speicherkapazität bietet, und diesen mit dem Aufpreis vergleichen.',
  ]],
  ['Was darf mein Batteriespeicher kosten, damit er sich lohnt?', [
    'Vergleichen Sie den berechneten finanziellen Nutzen mit den gesamten Kosten Ihres Speicherangebots. Der kumulierte Speichernutzen dient Ihnen dabei als Orientierung. Anschaffungs-, Installations- und Wartungskosten sowie eine Abzinsung sind im berechneten Nutzen nicht berücksichtigt.',
  ]],
  ['Lohnt es sich, meinen vorhandenen Batteriespeicher zu erweitern?', [
    'Entscheidend ist, welchen zusätzlichen finanziellen Nutzen die größere Speicherkapazität bietet. Vergleichen Sie dazu den berechneten Nutzen Ihrer bisherigen Speichergröße mit dem Nutzen einer größeren Kapazität. Die Differenz dient als Orientierung für die Bewertung der Erweiterungskosten.',
    'Das Modell rechnet jede Speichergröße als neuen Speicher mit der jeweiligen nutzbaren Kapazität. Der tatsächliche Zustand und das Alter Ihres vorhandenen Batteriespeichers werden bei diesem Kapazitätsvergleich nicht individuell berücksichtigt. Die technische Machbarkeit einer Erweiterung wird nicht geprüft.',
  ]],
  ['Lohnt sich ein Batteriespeicher mit Wärmepumpe und Elektroauto?', [
    'Nicht automatisch. Ein höherer Stromverbrauch bedeutet nicht zwangsläufig einen höheren finanziellen Speichernutzen. Entscheidend ist, wann Ihre Wärmepumpe Strom benötigt und wann Ihr Elektroauto geladen wird.',
    'Beides fließt in die Speichersimulation ein: die Wärmepumpe über gemessene Referenzprofile, das Elektroauto über ein modelliertes Heimladeprofil je nach gewählter Ladestrategie. Die Profile werden auf Ihre Angaben skaliert; es sind keine Messwerte Ihrer eigenen Geräte.',
  ]],
  ['Ist es günstiger, Solarstrom einzuspeisen oder selbst zu speichern?', [
    'Entscheidend sind die vermiedenen Stromkosten, die entgangene Einspeisevergütung und die Speicherverluste. Wenn die spätere Eigennutzung einen höheren finanziellen Wert als die direkte Einspeisung hat, entsteht ein zusätzlicher finanzieller Nutzen. Ob sich die Anschaffung eines Batteriespeichers insgesamt lohnt, hängt außerdem von seinen Kosten und seiner tatsächlichen Nutzung ab.',
  ]],
  ['Was passiert mit der Wirtschaftlichkeit, wenn mein Speicher altert?', [
    'SPEICHERWERT berücksichtigt die abnehmende nutzbare Speicherkapazität für jedes Betriebsjahr. Das Modell geht von einer linear sinkenden Kapazität auf 80 % nach 10 Jahren und 70 % nach 15 Jahren aus. Gleichzeitig werden unterschiedliche Strompreisentwicklungen betrachtet (1 %, 2 % oder 3 % pro Jahr, als Szenarien und nicht als Prognose).',
    'Diese Werte sind Modellannahmen, keine Herstellergarantie. Die angenommene Restkapazität von 70 % nach 15 Jahren ist eine Extrapolation.',
  ]],
]
