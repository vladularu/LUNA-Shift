import { beforeEach, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, renderHook, waitFor, within } from "@testing-library/react-native";
import { getAnimatedStyle, useSharedValue } from "react-native-reanimated";
import type { SharingCalendarView, SharingController } from "@/domain/sharing-ui-contract";
import { PrivateCloudContext } from "@/features/private-cloud/private-cloud-context";
import { Platform, StyleSheet } from "react-native";
import { MINIMUM_TOUCH_TARGET } from "@/theme/tokens";
import { SharedCalendarFilters } from "./shared-calendar-filters";
import { AppErrorBoundary } from "@/ui/app-error-boundary";

const mockSetVisible = jest.fn<SharingController["setVisible"]>().mockResolvedValue();
let mockController: Pick<
  SharingController,
  | "status"
  | "calendars"
  | "busy"
  | "error"
  | "offline"
  | "setVisible"
  | "loadProfilePhotos"
  | "profilePhotosAvailable"
>;
jest.mock("@/features/sharing/sharing-ui-provider", () => ({
  useSharingUiController: () => mockController,
}));
const foreign: SharingCalendarView = {
  id: "foreign",
  name: "Selena Müller",
  color: "#527D92",
  visibility: "DETAILS",
  isOwner: false,
  visible: true,
  publishedAt: "2026-10-13T18:00:00Z",
  syncState: "current",
  members: [],
  invites: [],
};
beforeEach(() => {
  jest
    .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useWindowDimensions")
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  mockSetVisible.mockReset().mockResolvedValue();
  mockController = {
    status: "loading",
    calendars: [],
    busy: false,
    error: false,
    setVisible: mockSetVisible,
  };
});
it("shows an explicitly shared recipient photo and falls back after permission removal", async () => {
  const uri = "data:image/jpeg;base64,/9j/AAAA";
  const loadProfilePhotos = jest
    .fn<NonNullable<SharingController["loadProfilePhotos"]>>()
    .mockResolvedValue();
  mockController = {
    ...mockController,
    profilePhotosAvailable: true,
    calendars: [{ ...foreign, profilePhotoUri: uri }],
    loadProfilePhotos,
  };
  const screen = await render(<AccountFilters />);
  expect(loadProfilePhotos).toHaveBeenCalledWith([foreign.id], expect.any(String));
  expect(
    screen.getByTestId("calendar-person-photo", { includeHiddenElements: true }).props.source.uri,
  ).toBe(uri);
  expect(screen.queryByText("SM", { includeHiddenElements: true })).toBeNull();
  mockController = { ...mockController, calendars: [foreign] };
  await screen.rerender(<AccountFilters />);
  expect(screen.queryByTestId("calendar-person-photo", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText("SM", { includeHiddenElements: true })).toBeTruthy();
  await screen.unmount();
  expect(loadProfilePhotos).toHaveBeenLastCalledWith([], expect.any(String));
});

function AccountFilters({
  accountId = "account-a",
  name = "Vlad Ularu",
  ready = true,
  photoUri = null,
}: {
  readonly accountId?: string | null;
  readonly name?: string;
  readonly ready?: boolean;
  readonly photoUri?: string | null;
}) {
  return (
    <PrivateCloudContext
      value={
        {
          user: accountId ? { id: accountId, displayName: name } : null,
          ready,
          photo: { uri: photoUri },
        } as never
      }
    >
      <SharedCalendarFilters ownVisible onOwnVisible={jest.fn()} />
    </PrivateCloudContext>
  );
}

it("shows stable short names below avatars while keeping full names and selection accessible", async () => {
  mockController = {
    ...mockController,
    calendars: [
      foreign,
      { ...foreign, id: "laura", name: "Laura Trost", visible: false },
      { ...foreign, id: "elodie", name: "  élodie   Grün  " },
    ],
  };
  const screen = await render(<AccountFilters />);
  for (const initials of ["VU", "SM", "LT", "ÉG"])
    expect(screen.getByText(initials, { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText("Mein Plan")).toHaveStyle({ textAlign: "center", fontWeight: "600" });
  expect(screen.queryByText("Ich")).toBeNull();
  expect(screen.getByText("Selena")).toHaveStyle({ textAlign: "center" });
  expect(screen.getByText("Laura")).toHaveStyle({ fontWeight: "400" });
  expect(screen.getByText("Laura")).toBeTruthy();
  expect(screen.queryByText("Selena Müller")).toBeNull();
  expect(screen.queryByText("Laura Trost")).toBeNull();
  expect(
    screen.getByRole("button", { name: "Selena Müller anzeigen", selected: true }),
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Laura Trost anzeigen", selected: false }),
  ).toBeTruthy();
  for (const button of screen.getAllByRole("button"))
    expect(button).toHaveStyle({
      minWidth: MINIMUM_TOUCH_TARGET,
      minHeight: 48,
      flexDirection: "column",
      alignItems: "center",
      width: 74,
    });
});

it("allows a second line for longer names without fixing the row height", async () => {
  mockController = {
    ...mockController,
    calendars: [
      { ...foreign, name: "Maximiliane Sommer" },
      { ...foreign, id: "other", name: "Maximiliane Schwarz" },
    ],
  };
  const screen = await render(<AccountFilters />);
  const viewport = screen.getByTestId("calendar-person-filter-viewport");
  expect(StyleSheet.flatten(viewport.props.style).height).toBeUndefined();
  expect(screen.getByText("Maximiliane Sommer").props.numberOfLines).toBe(2);
  expect(screen.getByText("Maximiliane Schwarz").props.numberOfLines).toBe(2);
});

it("shows only the ready signed-in account photo and clears it during account changes", async () => {
  mockController = { ...mockController, calendars: [foreign] };
  const photoUri = "data:image/jpeg;base64,/9j/AAAA";
  const screen = await render(<AccountFilters photoUri={photoUri} />);
  const avatar = screen.getByTestId("calendar-own-avatar");
  expect(avatar).toHaveStyle({ transform: [{ translateX: -2 }] });
  expect(within(avatar).queryByText("Mein Plan")).toBeNull();
  expect(within(avatar).queryByText("SM", { includeHiddenElements: true })).toBeNull();
  const photo = within(avatar).getByTestId("calendar-person-photo", {
    includeHiddenElements: true,
  });
  expect(photo.props.source.uri).toBe(photoUri);
  expect(photo).toHaveStyle({
    width: 40,
    height: 40,
  });
  expect(screen.queryByText("VU", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText("SM", { includeHiddenElements: true })).toBeTruthy();
  await screen.rerender(<AccountFilters photoUri={photoUri} ready={false} />);
  expect(screen.queryByTestId("calendar-person-photo", { includeHiddenElements: true })).toBeNull();
  await screen.rerender(<AccountFilters accountId="account-b" name="Alex Sommer" />);
  expect(screen.getByText("AS", { includeHiddenElements: true })).toBeTruthy();
  expect(screen.queryByText("VU", { includeHiddenElements: true })).toBeNull();
  await screen.rerender(<AccountFilters accountId={null} photoUri={photoUri} />);
  expect(screen.queryByTestId("calendar-person-photo", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByRole("button", { name: "Meinen Kalender anzeigen" })).toBeTruthy();
});

it("falls back to initials after an image error and tries a replacement photo", async () => {
  const screen = await render(<AccountFilters photoUri="file:///old-photo.jpg" />);
  await fireEvent(
    screen.getByTestId("calendar-person-photo", { includeHiddenElements: true }),
    "error",
  );
  expect(screen.queryByTestId("calendar-person-photo", { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText("VU", { includeHiddenElements: true })).toBeTruthy();
  await screen.rerender(<AccountFilters photoUri="file:///new-photo.jpg" />);
  expect(
    screen.getByTestId("calendar-person-photo", { includeHiddenElements: true }).props.source.uri,
  ).toBe("file:///new-photo.jpg");
});

it("fades every profile without unmounting the row or leaving invisible buttons active", async () => {
  mockController = { ...mockController, calendars: [foreign] };
  const clock = await renderHook(() => useSharedValue(0));
  const progress = clock.result.current;
  const props = { ownVisible: true, onOwnVisible: jest.fn(), plannerProgress: progress };
  const screen = await render(<SharedCalendarFilters {...props} />);
  const row = screen.getByTestId("calendar-planner-profiles");
  const viewport = screen.getByTestId("calendar-person-filter-viewport");
  await screen.rerender(<SharedCalendarFilters {...props} plannerActive />);
  await act(() => {
    progress.value = 0.5;
  });
  expect(getAnimatedStyle(row)).toMatchObject({ opacity: 0 });
  expect(row.props.pointerEvents).toBe("none");
  expect(screen.queryByRole("button", { name: "Meinen Kalender anzeigen" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Selena Müller anzeigen" })).toBeNull();
  await act(() => {
    progress.value = 0;
  });
  await screen.rerender(<SharedCalendarFilters {...props} />);
  expect(getAnimatedStyle(row)).toMatchObject({ opacity: 1 });
  expect(screen.getByTestId("calendar-person-filter-viewport")).toBe(viewport);
  expect(screen.getByRole("button", { name: "Meinen Kalender anzeigen" })).toBeTruthy();
});

it("keeps the first filter viewport and own button while startup hydrates and sharing changes", async () => {
  const onOwnVisible = jest.fn();
  const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={onOwnVisible} />);
  const own = screen.getByRole("button", { name: "Meinen Kalender anzeigen" });
  const viewport = screen.getByTestId("calendar-person-filter-viewport");
  for (const next of [
    { status: "signedIn" as const, calendars: [] },
    { status: "signedIn" as const, calendars: [foreign] },
    { status: "signedIn" as const, calendars: [{ ...foreign, visible: false }] },
    { status: "signedIn" as const, calendars: [] },
    { status: "signedOut" as const, calendars: [] },
    { status: "unavailable" as const, calendars: [] },
  ]) {
    mockController = { ...mockController, ...next };
    await screen.rerender(<SharedCalendarFilters ownVisible onOwnVisible={onOwnVisible} />);
    expect(screen.getByRole("button", { name: "Meinen Kalender anzeigen" })).toBe(own);
    expect(screen.getByTestId("calendar-person-filter-viewport")).toBe(viewport);
    expect(viewport).toHaveStyle({ minHeight: 67 });
    expect(own).toHaveStyle({ width: 74, alignItems: "center" });
    expect(viewport.props.contentContainerStyle).toMatchObject({ paddingHorizontal: 3 });
    expect(Boolean(screen.queryByRole("button", { name: "Selena Müller anzeigen" }))).toBe(
      next.calendars.length > 0,
    );
  }
});
it.each(["loading", "signedOut", "unavailable"] as const)(
  "keeps own visibility local while sharing is %s",
  async (status) => {
    mockController = { ...mockController, status };
    const onOwnVisible = jest.fn();
    const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={onOwnVisible} />);
    await fireEvent.press(screen.getByRole("button", { name: "Meinen Kalender anzeigen" }));
    expect(onOwnVisible).toHaveBeenLastCalledWith(false);
    await screen.rerender(<SharedCalendarFilters ownVisible={false} onOwnVisible={onOwnVisible} />);
    expect(
      screen.getByRole("button", { name: "Meinen Kalender anzeigen", selected: false }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Meinen Kalender anzeigen" }));
    expect(onOwnVisible).toHaveBeenLastCalledWith(true);
    expect(mockSetVisible).not.toHaveBeenCalled();
  },
);
it("adds shared visibility controls inside the same horizontal row", async () => {
  mockController = { ...mockController, status: "signedIn", calendars: [foreign] };
  const onOwnVisible = jest.fn();
  const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={onOwnVisible} />);
  const viewport = screen.getByTestId("calendar-person-filter-viewport");
  expect(viewport.props.horizontal).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Selena Müller anzeigen" }));
  await waitFor(() => expect(mockSetVisible).toHaveBeenCalledWith("foreign", false));
  expect(onOwnVisible).not.toHaveBeenCalled();
  expect(viewport).toHaveStyle({ minHeight: 67, marginBottom: 4 });
});

it("keeps person controls responsive during cloud work and pending local saves", async () => {
  let finish!: () => void;
  mockSetVisible.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  mockController = { ...mockController, status: "signedIn", calendars: [foreign], busy: true };
  const onOwnVisible = jest.fn();
  const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={onOwnVisible} />);
  await fireEvent.press(screen.getByRole("button", { name: "Selena Müller anzeigen" }));
  expect(mockSetVisible).toHaveBeenLastCalledWith("foreign", false);
  mockController = { ...mockController, calendars: [{ ...foreign, visible: false }] };
  await screen.rerender(<SharedCalendarFilters ownVisible onOwnVisible={onOwnVisible} />);
  expect(
    screen.getByRole("button", { name: "Selena Müller anzeigen", selected: false }),
  ).toBeEnabled();
  await fireEvent.press(screen.getByRole("button", { name: "Selena Müller anzeigen" }));
  expect(mockSetVisible).toHaveBeenLastCalledWith("foreign", true);
  await fireEvent.press(screen.getByRole("button", { name: "Meinen Kalender anzeigen" }));
  expect(onOwnVisible).toHaveBeenCalledWith(false);
  await act(async () => {
    finish();
  });
});

it("shows a persistence error without locking the person controls", async () => {
  mockController = { ...mockController, status: "signedIn", offline: true, calendars: [foreign] };
  mockSetVisible.mockRejectedValueOnce(new Error("disk full"));
  const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={jest.fn()} />);
  await fireEvent.press(screen.getByRole("button", { name: "Selena Müller anzeigen" }));
  await waitFor(() =>
    expect(
      screen.getByText("Freigaben konnten nicht aktualisiert werden. Versuche es erneut."),
    ).toBeTruthy(),
  );
  expect(screen.getByRole("button", { name: "Selena Müller anzeigen" })).toBeEnabled();
});

it("shows a quiet cached offline state and clears it after reconnection", async () => {
  mockController = {
    ...mockController,
    offline: true,
    calendars: [{ ...foreign, syncState: "offline" }],
  };
  const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={jest.fn()} />);
  expect(screen.getByText("Offline · Gespeicherter Stand")).toBeTruthy();
  expect(
    screen.queryByText("Freigaben konnten nicht aktualisiert werden. Versuche es erneut."),
  ).toBeNull();
  expect(screen.getByRole("button", { name: "Selena Müller anzeigen" })).toBeEnabled();
  mockController = { ...mockController, offline: false, calendars: [foreign] };
  await screen.rerender(<SharedCalendarFilters ownVisible onOwnVisible={jest.fn()} />);
  expect(screen.queryByText("Offline · Gespeicherter Stand")).toBeNull();
});

it("does not claim an expired or absent cache is displayed and keeps real errors visible", async () => {
  mockController = {
    ...mockController,
    offline: true,
    calendars: [{ ...foreign, syncState: "expired" }],
  };
  const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={jest.fn()} />);
  expect(screen.getByText("Offline · Freigaben werden später aktualisiert")).toBeTruthy();
  mockController = { ...mockController, error: true };
  await screen.rerender(<SharedCalendarFilters ownVisible onOwnVisible={jest.fn()} />);
  expect(
    screen.getByText("Freigaben konnten nicht aktualisiert werden. Versuche es erneut."),
  ).toBeTruthy();
  expect(screen.queryByText("Offline · Freigaben werden später aktualisiert")).toBeNull();
});

it("reports a failed person save even when another person was toggled afterwards", async () => {
  let fail!: (error: Error) => void;
  mockSetVisible.mockReturnValueOnce(
    new Promise<void>((_resolve, reject) => {
      fail = reject;
    }),
  );
  mockController = {
    ...mockController,
    status: "signedIn",
    calendars: [foreign, { ...foreign, id: "other", name: "Sam" }],
  };
  const screen = await render(<SharedCalendarFilters ownVisible onOwnVisible={jest.fn()} />);
  await fireEvent.press(screen.getByRole("button", { name: "Selena Müller anzeigen" }));
  await fireEvent.press(screen.getByRole("button", { name: "Sam anzeigen" }));
  await act(async () => {
    fail(new Error("disk full"));
  });
  expect(
    screen.getByText("Freigaben konnten nicht aktualisiert werden. Versuche es erneut."),
  ).toBeTruthy();
});

it.each(["layout", "scroll"] as const)(
  "keeps the calendar mounted when batched %s updates outlive released native events",
  async (kind) => {
    const loadProfilePhotos = jest
      .fn<NonNullable<SharingController["loadProfilePhotos"]>>()
      .mockResolvedValue();
    mockController = {
      ...mockController,
      profilePhotosAvailable: true,
      calendars: Array.from({ length: 20 }, (_, index) => ({
        ...foreign,
        id: "person-" + index,
      })),
      loadProfilePhotos,
    };
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    const screen = await render(
      <AppErrorBoundary>
        <AccountFilters />
      </AppErrorBoundary>,
    );
    const viewport = screen.getByTestId("calendar-person-filter-viewport");
    await act(async () => {
      // React Native releases synthetic events after dispatch, before queued updaters run.
      for (const value of kind === "layout" ? [448, 224] : [224, 1096]) {
        let released = false;
        const event = {
          get nativeEvent() {
            return released ? null : { layout: { width: value }, contentOffset: { x: value } };
          },
        };
        if (kind === "layout") viewport.props.onLayout(event);
        else viewport.props.onScroll(event);
        released = true;
      }
    });
    expect(screen.getByTestId("calendar-person-filter-viewport")).toBeTruthy();
    expect(screen.queryByText("Diagnosecode: APP_RENDER_FAILED")).toBeNull();
    expect(loadProfilePhotos).toHaveBeenLastCalledWith(
      kind === "layout"
        ? ["person-0", "person-1", "person-2"]
        : Array.from({ length: 5 }, (_, index) => "person-" + (index + 9)),
      expect.any(String),
    );
    expect(errors).not.toHaveBeenCalled();
  },
);

it.each([
  { platform: "ios", height: 70 },
  { platform: "android", height: 84 },
] as const)(
  "keeps named person controls at large system text sizes on $platform",
  async ({ platform, height }) => {
    jest.replaceProperty(Platform, "OS", platform);
    jest
      .spyOn(
        jest.requireActual<typeof import("react-native")>("react-native"),
        "useWindowDimensions",
      )
      .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 2 });
    mockController = { ...mockController, calendars: [foreign] };
    const screen = await render(<AccountFilters />);
    expect(
      StyleSheet.flatten(screen.getByTestId("calendar-person-filter-viewport").props.style)
        .minHeight,
    ).toBe(height);
    expect(screen.getByText("Selena")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Selena Müller anzeigen" })).toBeEnabled();
  },
);
it("keeps the person's visible name when their photo changes", async () => {
  mockController = {
    ...mockController,
    calendars: [{ ...foreign, profilePhotoUri: "data:image/jpeg;base64,first" }],
  };
  const screen = await render(<AccountFilters />);
  expect(screen.getByText("Selena")).toBeTruthy();
  mockController = {
    ...mockController,
    calendars: [{ ...foreign, profilePhotoUri: "data:image/jpeg;base64,replacement" }],
  };
  await screen.rerender(<AccountFilters />);
  expect(screen.getByText("Selena")).toBeTruthy();
  expect(
    screen.getByTestId("calendar-person-photo", { includeHiddenElements: true }).props.source.uri,
  ).toBe("data:image/jpeg;base64,replacement");
});
