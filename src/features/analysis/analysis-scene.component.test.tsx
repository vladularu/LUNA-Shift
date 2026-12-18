import { expect, it } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { Profiler } from "react";
import { Text } from "react-native";
import { AnalysisScene } from "./analysis-scene";
import { AnalysisMonthTransition } from "./analysis-month-transition";

it("commits a ready month once when returning from salary", async () => {
  const commits: string[] = [];
  const page = (focused: boolean, value: string) => (
    <Profiler id="report" onRender={(_, phase) => commits.push(phase)}>
      <AnalysisScene focused={focused}>
        <AnalysisMonthTransition month="2026-12" ready available>
          <Text>{value}</Text>
        </AnalysisMonthTransition>
      </AnalysisScene>
    </Profiler>
  );
  const screen = await render(page(true, "Dezember"));
  await screen.rerender(page(false, "Laden"));
  expect(screen.getByText("Dezember")).toBeTruthy();
  commits.length = 0;
  await screen.rerender(page(true, "Aktualisiert"));
  expect(screen.getByText("Aktualisiert")).toBeTruthy();
  expect(commits).toEqual(["update"]);
});

it("keeps the previous report under an open native detail page instead of replacing it with loading", async () => {
  const screen = await render(
    <AnalysisScene focused>
      <Text>Jahresbericht 2030</Text>
    </AnalysisScene>,
  );
  await screen.rerender(
    <AnalysisScene focused={false}>
      <Text>Wird geladen</Text>
    </AnalysisScene>,
  );
  expect(screen.getByText("Jahresbericht 2030")).toBeTruthy();
  expect(screen.queryByText("Wird geladen")).toBeNull();
  await screen.rerender(
    <AnalysisScene focused>
      <Text>Jahresbericht 2030 aktualisiert</Text>
    </AnalysisScene>,
  );
  expect(screen.getByText("Jahresbericht 2030 aktualisiert")).toBeTruthy();
});

it("keeps live values and explicit failures current while the page is focused", async () => {
  const screen = await render(
    <AnalysisScene focused>
      <Text>Monatsbericht</Text>
    </AnalysisScene>,
  );
  await screen.rerender(
    <AnalysisScene focused>
      <Text>Prüfung nicht verfügbar</Text>
    </AnalysisScene>,
  );
  expect(screen.getByText("Prüfung nicht verfügbar")).toBeTruthy();
});
