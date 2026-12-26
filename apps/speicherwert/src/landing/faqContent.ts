/**
 * Customer FAQ of the landing page. Pure data, rendered on the server with
 * every answer in the HTML.
 *
 * Every statement mirrors the implemented model (docs/internal/speicherwert-model.md):
 * capacity comparison of new batteries, cumulative undiscounted benefit before
 * investment costs, linear ageing scenario, price growth scenarios, measured
 * heat-pump reference profiles and a generated EV home-charging profile.
 * NOT claimed: dynamic tariffs, grid-charging arbitrage, backup-power value,
 * manufacturer-specific systems, retrofit compatibility or condition of an
 * existing battery, guaranteed prices or returns, net profit or a price limit.
 */
import { ageingScenario, growthRatesText, modelScope } from "./modelFacts";

export type FaqItem = { id: string; question: string; answer: string[] };

export const FAQ_EYEBROW = "Häufig gestellte Fragen";
export const FAQ_TITLE = "Was Sie vor dem Speicherkauf wissen sollten.";

export function faqItems(): FaqItem[] {
  const scope = modelScope();
  const ageing = ageingScenario();
  return [
    {
      id: "lohnt-sich-ein-speicher",
      question: "Lohnt sich ein Batteriespeicher für meine PV-Anlage überhaupt?",
      answer: [
        "Das hängt von Ihrer Stromerzeugung, Ihrem Verbrauchsverhalten, Ihrem Strompreis und Ihrer Einspeisevergütung ab. SPEICHERWERT berechnet den zusätzlichen finanziellen Nutzen eines Batteriespeichers gegenüber derselben PV-Anlage ohne Speicher. Diesen Nutzen können Sie mit den Kosten des Speichers vergleichen.",
      ],
    },
    {
      id: "wie-viel-sparen",
      question: "Wie viel Geld kann ich mit einem Batteriespeicher sparen?",
      answer: [
        "Ein Batteriespeicher kann Ihren Strombezug aus dem Netz reduzieren. Von den eingesparten Stromkosten muss jedoch die entgangene Einspeisevergütung abgezogen werden. SPEICHERWERT berechnet daraus den kumulierten finanziellen Nutzen über 10 und 15 Jahre vor Investitionskosten.",
      ],
    },
    {
      id: "welche-speichergroesse",
      question: "5, 10 oder 15 kWh – welche Speichergröße lohnt sich finanziell?",
      answer: [
        `Ein größerer Batteriespeicher bringt nicht automatisch einen entsprechend höheren finanziellen Nutzen. SPEICHERWERT untersucht ${scope.sizeCount} Speichergrößen von ${scope.minKwh} bis ${scope.maxKwh} kWh in 1-kWh-Schritten. So können Sie erkennen, welchen zusätzlichen finanziellen Nutzen eine größere Speicherkapazität bietet, und diesen mit dem Aufpreis vergleichen.`,
      ],
    },
    {
      id: "was-darf-er-kosten",
      question: "Was darf mein Batteriespeicher kosten, damit er sich lohnt?",
      answer: [
        "Vergleichen Sie den berechneten finanziellen Nutzen mit den gesamten Kosten Ihres Speicherangebots. Der kumulierte Speichernutzen dient Ihnen dabei als Orientierung. Anschaffungs-, Installations- und Wartungskosten sowie eine Abzinsung sind im berechneten Nutzen nicht berücksichtigt.",
      ],
    },
    {
      id: "speicher-erweitern",
      question: "Lohnt es sich, meinen vorhandenen Batteriespeicher zu erweitern?",
      answer: [
        "Entscheidend ist, welchen zusätzlichen finanziellen Nutzen die größere Speicherkapazität bietet. Vergleichen Sie dazu den berechneten Nutzen Ihrer bisherigen Speichergröße mit dem Nutzen einer größeren Kapazität. Die Differenz dient als Orientierung für die Bewertung der Erweiterungskosten.",
        "Das Modell rechnet jede Speichergröße als neuen Speicher mit der jeweiligen nutzbaren Kapazität. Der tatsächliche Zustand und das Alter Ihres vorhandenen Batteriespeichers werden bei diesem Kapazitätsvergleich nicht individuell berücksichtigt. Die technische Machbarkeit einer Erweiterung wird nicht geprüft.",
      ],
    },
    {
      id: "waermepumpe-und-elektroauto",
      question: "Lohnt sich ein Batteriespeicher mit Wärmepumpe und Elektroauto?",
      answer: [
        "Nicht automatisch. Ein höherer Stromverbrauch bedeutet nicht zwangsläufig einen höheren finanziellen Speichernutzen. Entscheidend ist, wann Ihre Wärmepumpe Strom benötigt und wann Ihr Elektroauto geladen wird.",
        "Beides fließt in die Speichersimulation ein: die Wärmepumpe über gemessene Referenzprofile, das Elektroauto über ein modelliertes Heimladeprofil je nach gewählter Ladestrategie. Die Profile werden auf Ihre Angaben skaliert; es sind keine Messwerte Ihrer eigenen Geräte.",
      ],
    },
    {
      id: "einspeisen-oder-speichern",
      question: "Ist es günstiger, Solarstrom einzuspeisen oder selbst zu speichern?",
      answer: [
        "Entscheidend sind die vermiedenen Stromkosten, die entgangene Einspeisevergütung und die Speicherverluste. Wenn die spätere Eigennutzung einen höheren finanziellen Wert als die direkte Einspeisung hat, entsteht ein zusätzlicher finanzieller Nutzen. Ob sich die Anschaffung eines Batteriespeichers insgesamt lohnt, hängt außerdem von seinen Kosten und seiner tatsächlichen Nutzung ab.",
      ],
    },
    {
      id: "alterung",
      question: "Was passiert mit der Wirtschaftlichkeit, wenn mein Speicher altert?",
      answer: [
        `SPEICHERWERT berücksichtigt die abnehmende nutzbare Speicherkapazität für jedes Betriebsjahr. Das Modell geht von einer linear sinkenden Kapazität auf ${ageing.after10Pct} % nach 10 Jahren und ${ageing.after15Pct} % nach 15 Jahren aus. Gleichzeitig werden unterschiedliche Strompreisentwicklungen betrachtet (${growthRatesText()} pro Jahr, als Szenarien und nicht als Prognose).`,
        `Diese Werte sind Modellannahmen, keine Herstellergarantie. Die angenommene Restkapazität von ${ageing.after15Pct} % nach 15 Jahren ist eine Extrapolation.`,
      ],
    },
  ];
}
