import type { ComponentProps, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { FavoritesAndPins } from "../../hooks/useFavoritesAndPins";
import type { PackageEntry, View, VulnerabilityReport } from "../../types";
import { translateColumns } from "../../utils/tableColumns";
import { openVulnerabilities } from "../../utils/vulnerabilities";
import PackageInfoFooter, { InfoFooter } from "../PackageInfoFooter";
import {
    FavoritesFilterButton,
    PackageListLayout,
    PackageToolbarGroup,
    PackageViewToggle,
    PinnedFilterButton,
    RefreshButton,
} from "../PackageListLayout";
import PackageTable, { type PackageTableProps, type PackageTableRef } from "../PackageTable";

/** What all package lists have in common: the rows, the selection, search and filters. */
export interface PackageListState {
    view: View;
    packages: PackageEntry[];
    tableRef: RefObject<PackageTableRef | null>;
    cards: boolean;
    onCardsChange: (cards: boolean) => void;
    searchQuery: string;
    onSearchChange: (query: string) => void;
    searchPlaceholder: string;
    /** The search the rows are for: follows the typed one with a short delay. */
    appliedSearch: string;
    /** Shown when the search finds nothing in this list. */
    searchEmptyState: ReactNode;
    favorites: FavoritesAndPins;
    selectedPackage: PackageEntry | null;
    onSelect: (pkg: PackageEntry) => void;
    onShowInfo: (pkg: PackageEntry) => void;
    loadingDetailsFor: string | null;
    onSelectDependency: (name: string) => void;
    vulnerabilityReport: VulnerabilityReport | null;
}

interface PackageViewProps {
    list: PackageListState;
    title: string;
    /** i18n key of the footer text; without it there is no footer. */
    footerKey?: string;
    columns: Parameters<typeof translateColumns>[0];
    loading: boolean;
    errors: ComponentProps<typeof PackageListLayout>["errors"];
    /** Offers to show the packages as cards. */
    withCards?: boolean;
    /** Offers to show only pinned packages. */
    withPinnedFilter?: boolean;
    refresh?: ComponentProps<typeof RefreshButton>;
    /** More buttons after the refresh button. */
    actions?: ReactNode;
    toolbar?: ReactNode;
    notices?: ReactNode;
    /** Shown instead of the table. */
    emptyState?: ReactNode;
    /** What the rows of this list offer, such as installing or updating. */
    table: Omit<
        PackageTableProps,
        "packages" | "selectedPackage" | "loading" | "onSelect" | "columns" | "cards" | "searchQuery" | "noResults"
    >;
}

/** One package list: installed, outdated, all available packages ... */
export default function PackageView({
    list,
    title,
    footerKey,
    columns,
    loading,
    errors,
    withCards = false,
    withPinnedFilter = false,
    refresh,
    actions,
    toolbar,
    notices,
    emptyState,
    table,
}: PackageViewProps) {
    const { t } = useTranslation();
    const { favorites, selectedPackage } = list;
    const cards = withCards && list.cards;
    return (
        <PackageListLayout
            title={title}
            actions={
                <>
                    {withCards && <PackageViewToggle cards={cards} onChange={list.onCardsChange} />}
                    <PackageToolbarGroup>
                        <FavoritesFilterButton
                            active={favorites.showFavoritesOnly}
                            onToggle={() => favorites.setShowFavoritesOnly((prev) => !prev)}
                        />
                        {withPinnedFilter && (
                            <PinnedFilterButton
                                active={favorites.showPinnedOnly}
                                onToggle={() => favorites.setShowPinnedOnly((prev) => !prev)}
                            />
                        )}
                    </PackageToolbarGroup>
                    {refresh && <RefreshButton {...refresh} />}
                    {actions}
                </>
            }
            searchQuery={list.searchQuery}
            onSearchChange={list.onSearchChange}
            searchPlaceholder={list.searchPlaceholder}
            resultCount={list.packages.length}
            toolbar={toolbar}
            errors={errors}
            notices={notices}
            content={
                emptyState ?? (
                    <PackageTable
                        {...table}
                        ref={list.tableRef}
                        cards={cards}
                        packages={list.packages}
                        onToggleFavorite={favorites.handleToggleFavorite}
                        sortFavoritesToTop={favorites.sortFavoritesToTop}
                        selectedPackage={selectedPackage}
                        loading={loading}
                        onSelect={list.onSelect}
                        columns={translateColumns(columns, t)}
                        onShowInfo={list.onShowInfo}
                        searchQuery={list.appliedSearch}
                        noResults={list.appliedSearch ? list.searchEmptyState : undefined}
                    />
                )
            }
            infoFooter={
                footerKey &&
                (cards ? (
                    <InfoFooter footer={t(footerKey)} />
                ) : (
                    <PackageInfoFooter
                        footer={t(footerKey)}
                        packageEntry={selectedPackage}
                        loadingDetailsFor={list.loadingDetailsFor}
                        view={list.view}
                        onSelectDependency={list.onSelectDependency}
                        vulnerabilities={openVulnerabilities(list.vulnerabilityReport, selectedPackage)}
                    />
                ))
            }
        />
    );
}
