import { useEffect, useState } from "react";
import { BANK_HOLIDAYS } from "../utils/bankHolidays";

/** England and Wales bank holidays ("YYYY-MM-DD"), topped up from GOV.UK. */
export function useBankHolidays(): Set<string> {
  const [bankHolidays, setBankHolidays] = useState(
    () => new Set(BANK_HOLIDAYS),
  );

  useEffect(() => {
    let live = true;
    fetch("https://www.gov.uk/bank-holidays.json")
      .then((r) => r.json())
      .then((data) => {
        const events = data["england-and-wales"].events as { date: string }[];
        if (live) {
          setBankHolidays(
            new Set([...BANK_HOLIDAYS, ...events.map((e) => e.date)]),
          );
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return bankHolidays;
}
