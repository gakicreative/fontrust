import { ActivityToast } from "./components/ActivityToast";
import { AdobeKitsView } from "./components/AdobeKitsView";
import { CollectionOrFavoritesView } from "./components/CollectionOrFavoritesView";
import { EmptyState } from "./components/EmptyState";
import { FontFamilyList } from "./components/FontFamilyList";
import { GoogleFontsView } from "./components/GoogleFontsView";
import { PlaygroundView } from "./components/PlaygroundView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { SystemFontsView } from "./components/SystemFontsView";
import { TopToolbar } from "./components/TopToolbar";
import { useFontLibrary } from "./hooks/useFontLibrary";

export function App() {
  const {
    folders,
    allLocalFamilies,
    familyGroups,
    smartCounts,
    favorites,
    collections,
    settings,
    loading,
    busyAction,
    pendingFontIds,
    selectedView,
    setSelectedView,
    layoutMode,
    setLayoutMode,
    sidebarCollapsed,
    setSidebarCollapsed,
    searchQuery,
    setSearchQuery,
    formatFilter,
    setFormatFilter,
    sortBy,
    setSortBy,
    theme,
    setTheme,
    preview,
    setPreview,
    notices,
    dismissNotice,
    handleAddFolder,
    handleRemoveFolder,
    handleRescanFolder,
    toggleFontsActive,
    handleToggleFolderActive,
    updateSettings,
    handleHideToTray,
    handleQuitApp,
    handleRevealInExplorer,
    googleFamilies,
    googleLoading,
    googleCacheBytes,
    googlePendingIds,
    googleActiveCount,
    loadGoogleCatalog,
    toggleGoogleVariants,
    clearGoogleCache,
    systemFamilies,
    systemTotalFaces,
    creativeCloudCount,
    systemLoading,
    refreshSystemFonts,
    adobeStatus,
    adobeKits,
    adobeLoading,
    refreshAdobeState,
    connectAdobe,
    disconnectAdobe,
    addAdobeFamily,
    removeAdobeFamily,
    publishAdobeKit,
    isFavorite,
    handleToggleFavorite,
    handleCreateCollection,
    handleDeleteCollection,
    handleUpdateCollectionItem,
    playgroundBlocks,
    setPlaygroundBlocks,
    playgroundBg,
    setPlaygroundBg,
    playgroundMaxWidth,
    setPlaygroundMaxWidth,
    activePlaygroundBlockId,
    setActivePlaygroundBlockId,
    openInPlayground,
    updateState,
    checkForUpdates,
    installAvailableUpdate,
    aiBridgeStatus,
    handleSyncAiBridge,
    handleOpenAiBridgeFolder,
  } = useFontLibrary();

  const totalFaces = familyGroups.reduce((sum, g) => sum + g.totalCount, 0);
  const hasSearchOrFilter =
    searchQuery.trim().length > 0 ||
    formatFilter !== "all" ||
    (selectedView.kind === "smart" && selectedView.view !== "all");

  const activeCollection =
    selectedView.kind === "collection"
      ? collections.find((c) => c.id === selectedView.collectionId)
      : undefined;

  const activeFolder =
    selectedView.kind === "folder"
      ? folders.find(
          (f) => f.id.toLowerCase() === selectedView.folderId.toLowerCase()
        )
      : undefined;

  const viewTitle = (() => {
    if (selectedView.kind === "playground") return "Playground";
    if (selectedView.kind === "settings") return "Settings";
    if (selectedView.kind === "provider") {
      if (selectedView.provider === "google") return "Google Fonts";
      if (selectedView.provider === "system") return "System & Adobe CC";
      return "Adobe Web Kits";
    }
    if (activeCollection) return activeCollection.name;
    if (activeFolder) return activeFolder.name;
    if (selectedView.kind === "smart") {
      switch (selectedView.view) {
        case "active":
          return "Active Fonts";
        case "inactive":
          return "Inactive Fonts";
        case "variable":
          return "Variable Fonts";
        case "favorites":
          return "Favorites";
        case "all":
        default:
          return "All Fonts";
      }
    }
    return "FontRust";
  })();

  const showToolbar =
    selectedView.kind !== "playground" && selectedView.kind !== "settings";
  const showFormatChips =
    selectedView.kind === "folder" ||
    (selectedView.kind === "smart" && selectedView.view !== "favorites");
  const showLayoutToggle =
    showFormatChips ||
    (selectedView.kind === "provider" && selectedView.provider === "google");

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {!sidebarCollapsed && (
        <Sidebar
          folders={folders}
          collections={collections}
          selectedView={selectedView}
          smartCounts={smartCounts}
          googleTotalCount={googleFamilies.length}
          googleActiveCount={googleActiveCount}
          creativeCloudCount={creativeCloudCount}
          adobeConnected={adobeStatus.connected}
          adobeKitsCount={adobeKits.length}
          theme={theme}
          busyAction={busyAction}
          updateAvailableVersion={updateState.availableVersion}
          onSelectView={setSelectedView}
          onCollapse={() => setSidebarCollapsed(true)}
          onToggleTheme={() =>
            setTheme((prev) => (prev === "dark" ? "light" : "dark"))
          }
          onHideToTray={handleHideToTray}
          onAddFolder={handleAddFolder}
          onRemoveFolder={handleRemoveFolder}
          onRescanFolder={handleRescanFolder}
          onToggleFolderActive={handleToggleFolderActive}
          onCreateCollection={handleCreateCollection}
          onDeleteCollection={handleDeleteCollection}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {showToolbar && (
          <TopToolbar
            viewTitle={viewTitle}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            formatFilter={formatFilter}
            onFormatFilterChange={setFormatFilter}
            sortBy={sortBy}
            onSortChange={setSortBy}
            layoutMode={layoutMode}
            onLayoutModeChange={setLayoutMode}
            preview={preview}
            onPreviewChange={setPreview}
            totalFamilies={
              selectedView.kind === "provider" &&
              selectedView.provider === "google"
                ? googleFamilies.length
                : selectedView.kind === "provider" &&
                  selectedView.provider === "system"
                ? systemFamilies.length
                : familyGroups.length
            }
            totalFaces={
              selectedView.kind === "provider" &&
              selectedView.provider === "system"
                ? systemTotalFaces
                : totalFaces
            }
            showFormatChips={showFormatChips}
            showLayoutToggle={showLayoutToggle}
            busyAction={busyAction}
            onAddFolder={handleAddFolder}
          />
        )}

        <main className="min-h-0 flex-1 overflow-y-auto">
          {selectedView.kind === "settings" ? (
            <SettingsView
              settings={settings}
              theme={theme}
              folders={folders}
              googleCount={googleFamilies.length}
              googleActiveCount={googleActiveCount}
              googleCacheBytes={googleCacheBytes}
              googleLoading={googleLoading}
              creativeCloudCount={creativeCloudCount}
              systemTotalFaces={systemTotalFaces}
              systemLoading={systemLoading}
              adobeStatus={adobeStatus}
              adobeKits={adobeKits}
              adobeLoading={adobeLoading}
              updateState={updateState}
              aiBridgeStatus={aiBridgeStatus}
              onUpdateSettings={updateSettings}
              onSetTheme={setTheme}
              onHideToTray={handleHideToTray}
              onQuitApp={handleQuitApp}
              onCheckForUpdates={() => void checkForUpdates(false)}
              onInstallUpdate={() => void installAvailableUpdate()}
              onSyncAiBridge={() => void handleSyncAiBridge()}
              onOpenAiBridgeFolder={() => void handleOpenAiBridgeFolder()}
              onAddFolder={handleAddFolder}
              onRescanFolder={handleRescanFolder}
              onRemoveFolder={handleRemoveFolder}
              onSyncGoogle={() => loadGoogleCatalog(true)}
              onClearGoogleCache={clearGoogleCache}
              onRefreshSystem={() => refreshSystemFonts(false)}
              onConnectAdobe={connectAdobe}
              onDisconnectAdobe={disconnectAdobe}
              onRefreshAdobe={refreshAdobeState}
              onOpenView={(provider) =>
                setSelectedView({ kind: "provider", provider })
              }
            />
          ) : selectedView.kind === "playground" ? (
            <PlaygroundView
              blocks={playgroundBlocks}
              background={playgroundBg}
              maxWidth={playgroundMaxWidth}
              activeBlockId={activePlaygroundBlockId}
              localFamilies={allLocalFamilies}
              googleFamilies={googleFamilies}
              systemFamilies={systemFamilies}
              adobeKits={adobeKits}
              onChangeBlocks={setPlaygroundBlocks}
              onChangeBackground={setPlaygroundBg}
              onChangeMaxWidth={setPlaygroundMaxWidth}
              onSelectBlock={setActivePlaygroundBlockId}
            />
          ) : selectedView.kind === "provider" &&
            selectedView.provider === "google" ? (
            <GoogleFontsView
              families={googleFamilies}
              layoutMode={layoutMode}
              loading={googleLoading}
              cacheSizeBytes={googleCacheBytes}
              pendingIds={googlePendingIds}
              searchQuery={searchQuery}
              preview={preview}
              favorites={favorites}
              collections={collections}
              isFavorite={isFavorite}
              onRefreshCatalog={() => loadGoogleCatalog(true)}
              onClearCache={clearGoogleCache}
              onToggleVariants={toggleGoogleVariants}
              onToggleFavorite={handleToggleFavorite}
              onUpdateCollectionItem={handleUpdateCollectionItem}
              onCreateCollection={handleCreateCollection}
              onOpenInPlayground={openInPlayground}
            />
          ) : selectedView.kind === "provider" &&
            selectedView.provider === "system" ? (
            <SystemFontsView
              families={systemFamilies}
              totalFaces={systemTotalFaces}
              creativeCloudCount={creativeCloudCount}
              loading={systemLoading}
              searchQuery={searchQuery}
              preview={preview}
              collections={collections}
              isFavorite={isFavorite}
              onRefresh={() => refreshSystemFonts(false)}
              onToggleFavorite={handleToggleFavorite}
              onUpdateCollectionItem={handleUpdateCollectionItem}
              onCreateCollection={handleCreateCollection}
              onOpenInPlayground={openInPlayground}
            />
          ) : selectedView.kind === "provider" &&
            selectedView.provider === "adobe-kits" ? (
            <AdobeKitsView
              status={adobeStatus}
              kits={adobeKits}
              loading={adobeLoading}
              preview={preview}
              collections={collections}
              isFavorite={isFavorite}
              onConnect={connectAdobe}
              onDisconnect={disconnectAdobe}
              onRefresh={refreshAdobeState}
              onAddFamily={addAdobeFamily}
              onRemoveFamily={removeAdobeFamily}
              onPublishKit={publishAdobeKit}
              onToggleFavorite={handleToggleFavorite}
              onUpdateCollectionItem={handleUpdateCollectionItem}
              onCreateCollection={handleCreateCollection}
              onOpenInPlayground={openInPlayground}
            />
          ) : selectedView.kind === "smart" &&
            selectedView.view === "favorites" ? (
            <CollectionOrFavoritesView
              title="Favorites"
              subtitle="Starred fonts across Local Folders, Google Fonts, System/CC, and Adobe Kits"
              items={favorites}
              localFamilies={allLocalFamilies}
              googleFamilies={googleFamilies}
              systemFamilies={systemFamilies}
              adobeKits={adobeKits}
              preview={preview}
              onRemoveItem={handleToggleFavorite}
              onToggleLocalActive={toggleFontsActive}
              onToggleGoogleActive={(gf, active) =>
                toggleGoogleVariants(
                  gf,
                  gf.weights.flatMap((weight) =>
                    gf.styles.map((style) => ({ weight, style }))
                  ),
                  active
                )
              }
              onOpenInPlayground={openInPlayground}
            />
          ) : activeCollection ? (
            <CollectionOrFavoritesView
              title={activeCollection.name}
              subtitle="Custom cross-provider collection"
              accentColor={activeCollection.color}
              items={activeCollection.items}
              localFamilies={allLocalFamilies}
              googleFamilies={googleFamilies}
              systemFamilies={systemFamilies}
              adobeKits={adobeKits}
              preview={preview}
              onRemoveItem={(item) =>
                handleUpdateCollectionItem(activeCollection.id, item, false)
              }
              onToggleLocalActive={toggleFontsActive}
              onToggleGoogleActive={(gf, active) =>
                toggleGoogleVariants(
                  gf,
                  gf.weights.flatMap((weight) =>
                    gf.styles.map((style) => ({ weight, style }))
                  ),
                  active
                )
              }
              onOpenInPlayground={openInPlayground}
            />
          ) : loading ? (
            <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-muted)]">
              Scanning watched folders...
            </div>
          ) : familyGroups.length === 0 ? (
            <EmptyState
              hasFolders={folders.length > 0}
              hasSearchOrFilter={hasSearchOrFilter}
              onAddFolder={handleAddFolder}
              onOpenGoogleFonts={() =>
                setSelectedView({ kind: "provider", provider: "google" })
              }
              onClearFilters={() => {
                setSearchQuery("");
                setFormatFilter("all");
                setSelectedView({ kind: "smart", view: "all" });
              }}
            />
          ) : (
            <FontFamilyList
              groups={familyGroups}
              layoutMode={layoutMode}
              preview={preview}
              pendingFontIds={pendingFontIds}
              favorites={favorites}
              collections={collections}
              onToggleFontsActive={toggleFontsActive}
              onRevealInExplorer={handleRevealInExplorer}
              onToggleFavorite={handleToggleFavorite}
              onUpdateCollectionItem={handleUpdateCollectionItem}
              onCreateCollection={handleCreateCollection}
              onOpenInPlayground={openInPlayground}
            />
          )}
        </main>
      </div>

      <ActivityToast notices={notices} onDismiss={dismissNotice} />
    </div>
  );
}

export default App;
