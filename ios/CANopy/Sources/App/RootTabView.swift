import SwiftUI

enum AppTab: Hashable {
    case dashboard
    case commands
    case record
    case connection
    case help
}

struct RootTabView: View {
    @State private var selectedTab: AppTab = .dashboard
    @State private var engine = TelemetryEngine()
    @State private var signalStore = SignalStore()
    @State private var widgetStore = WidgetStore()

    @State private var showSplash = true
    @State private var forceFullLaunch = false
    @State private var showTutorialSheet = false
    @AppStorage("canopy_has_completed_onboarding") private var hasCompletedOnboarding = false
    @AppStorage("canopy_appearance_mode") private var appearanceRaw = AppearanceMode.system.rawValue

    private var activeAppearance: AppearanceMode {
        AppearanceMode(rawValue: appearanceRaw) ?? .system
    }

    var body: some View {
        ZStack {
            TabView(selection: $selectedTab) {
                NavigationStack {
                    DashboardView(
                        engine: engine,
                        signalStore: signalStore,
                        widgetStore: widgetStore,
                        onOpenConnection: { selectedTab = .connection },
                        onOpenCommands: { selectedTab = .commands }
                    )
                }
                .tabItem {
                    Label("Dashboard", systemImage: "gauge.with.dots.needle.67percent")
                }
                .tag(AppTab.dashboard)

                NavigationStack {
                    CommandsView(signalStore: signalStore, widgetStore: widgetStore)
                }
                .tabItem {
                    Label("Commands", systemImage: "list.bullet.rectangle")
                }
                .tag(AppTab.commands)

                NavigationStack {
                    RecordView(engine: engine, signalStore: signalStore, widgetStore: widgetStore)
                }
                .tabItem {
                    Label("Record", systemImage: "record.circle")
                }
                .tag(AppTab.record)

                NavigationStack {
                    ConnectionView(
                        engine: engine,
                        signalStore: signalStore,
                        widgetStore: widgetStore
                    )
                }
                .tabItem {
                    Label("Connection", systemImage: "dot.radiowaves.left.and.right")
                }
                .tag(AppTab.connection)

                NavigationStack {
                    HelpView(
                        widgetStore: widgetStore,
                        onReplayTutorial: { showTutorialSheet = true },
                        onReplayLaunchAnimation: {
                            forceFullLaunch = true
                            showSplash = true
                        }
                    )
                }
                .tabItem {
                    Label("Help", systemImage: "questionmark.circle")
                }
                .tag(AppTab.help)
            }
            .tint(AppTheme.Colors.accent)
            .fullScreenCover(isPresented: $showTutorialSheet) {
                OnboardingTutorialView {
                    hasCompletedOnboarding = true
                    showTutorialSheet = false
                }
            }

            if showSplash {
                GaugeSweepLaunchView(forceFull: forceFullLaunch) {
                    showSplash = false
                    forceFullLaunch = false
                    if !hasCompletedOnboarding {
                        showTutorialSheet = true
                    }
                }
                .transition(.opacity)
                .zIndex(10)
            }
        }
        .preferredColorScheme(activeAppearance.colorScheme)
        .onAppear {
            widgetStore.ensureDefaultWidgets(for: signalStore.libraryCommands)
        }
        .onChange(of: signalStore.activeVehicleName) { _, _ in
            if widgetStore.widgets.isEmpty {
                widgetStore.ensureDefaultWidgets(for: signalStore.libraryCommands)
            }
        }
    }
}
