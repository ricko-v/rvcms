'use client';

import type { MenuItemNode } from '@rvcms/core';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type AdminUiLocale = 'en' | 'id';
export type AdminStudioMode = 'simple' | 'developer';

export const ADMIN_LOCALE_STORAGE_KEY = 'rvcms-admin-locale';
export const ADMIN_STUDIO_MODE_STORAGE_KEY = 'rvcms-admin-studio-mode';

export const DEVELOPER_ONLY_ROUTES: ReadonlySet<string> = new Set([
  '/content-types',
  '/api-keys',
  '/api-docs',
  '/webhooks',
  '/redirects',
  '/roles',
  '/system',
  '/activity',
  '/email',
]);

export interface AdminDictionary {
  // Header & shell
  quickJump: string;
  viewSite: string;
  appearance: string;
  appearanceTooltip: string;
  securitySessions: string;
  changePassword: string;
  signOut: string;
  simpleMode: string;
  developerMode: string;
  developerModeHint: string;
  // Sidebar groups & menu labels
  dashboard: string;
  contentGroup: string;
  designMediaGroup: string;
  settingsTeamGroup: string;
  developerGroup: string;
  pages: string;
  posts: string;
  siteThemes: string;
  mediaLibrary: string;
  menus: string;
  forms: string;
  siteSettings: string;
  users: string;
  contentTypes: string;
  roles: string;
  redirects: string;
  systemBackup: string;
  activityLog: string;
  apiKeys: string;
  apiExplorer: string;
  webhooks: string;
  emailSmtp: string;
  // Dashboard
  overviewTitle: string;
  overviewSubtitle: string;
  refresh: string;
  newPrefix: string;
  published: string;
  draft: string;
  stored: string;
  analyticsTitle: string;
  cookieless: string;
  pageviews: string;
  formSubmits: string;
  activePages: string;
  topLocale: string;
  draftsQueueTitle: string;
  recentActivityTitle: string;
  viewAll: string;
  edit: string;
  publishDue: string;
  noDrafts: string;
  noActivity: string;
  // Onboarding Checklist
  onboardingTitle: string;
  onboardingSubtitle: string;
  onboardingDoneSubtitle: string;
  onboardingProgress: string;
  onboardingDismiss: string;
  onboardingShowGuide: string;
  step1Title: string;
  step1Desc: string;
  step1Cta: string;
  step2Title: string;
  step2Desc: string;
  step2Cta: string;
  step3Title: string;
  step3Desc: string;
  step3Cta: string;
  step4Title: string;
  step4Desc: string;
  step4Cta: string;
  openLiveSite: string;
  stepDone: string;
  // Starter Wizard
  starterButton: string;
  starterBannerTitle: string;
  starterBannerDesc: string;
  starterBannerCta: string;
  // Dashboard analytics & collection singular names
  dailyPageviews: string;
  peakPerDay: string;
  topPages: string;
  noVisitsYet: string;
  topReferrers: string;
  noReferrersYet: string;
  locales: string;
  devices: string;
  updatedPrefix: string;
  scheduledPrefix: string;
  dueNowPrefix: string;
  pageSingular: string;
  postSingular: string;
  // Collection List
  colCreatePrefix: string;
  colExport: string;
  colImport: string;
  colSearchPlaceholder: string;
  colActive: string;
  colTrash: string;
  colAll: string;
  colPublished: string;
  colDraft: string;
  colScheduled: string;
  colColumns: string;
  colVisibleColumns: string;
  colReset: string;
  colSaveView: string;
  colTable: string;
  colGrid: string;
  colKanban: string;
  colStatus: string;
  colActions: string;
  colDeletedAt: string;
  colHomepage: string;
  colRestore: string;
  colDelete: string;
  colDeletePermanently: string;
  colPublish: string;
  colSetDraft: string;
  colNoDocs: string;
  colGroupBy: string;
  colViews: string;
  colEdit: string;
  colDuplicate: string;
  // Menus View
  menusSubtitle: string;
  menusSimpleSubtitle: string;
  menusSeedDefaults: string;
  menusNewMenu: string;
  menusColName: string;
  menusColSlug: string;
  menusColLocation: string;
  menusColItems: string;
  menusColActive: string;
  menusColActions: string;
  menusLocationFrontend: string;
  menusLocationAdmin: string;
  menusEditMenu: string;
  menusSaveMenu: string;
  menusMenuName: string;
  menusActive: string;
  menusItemsHeading: string;
  menusAddLink: string;
  menusAddGroup: string;
  menusQuickPickPage: string;
  menusLabelPlaceholder: string;
  menusUrlPlaceholder: string;
  menusOpenNewTab: string;
  menusEmptyItems: string;
  menusTopLevelSuffix: string;
  menusHomeOption: string;
  menusPostsOption: string;
  menusTypeCustom: string;
  menusTypeCollection: string;
  menusTypeGroup: string;
  // Visual Page Studio
  studioOpenBtn: string;
  studioFormBtn: string;
  studioTabSections: string;
  studioTabTheme: string;
  studioTabContent: string;
  studioTabStyle: string;
  studioTabAi: string;
  studioAiEditTitle: string;
  studioAiEditPromptLabel: string;
  studioAiEditPlaceholder: string;
  studioAiToneLabel: string;
  studioAiApplyBtn: string;
  studioAiSuggestionsTitle: string;
  studioAiInsertTitle: string;
  studioAiInsertPlaceholder: string;
  studioAiInsertBtn: string;
  studioAiEditSectionTooltip: string;
  studioAiSuccess: string;
  studioAiInserted: string;
  studioAiUndoBtn: string;
  studioAddSection: string;
  studioAddHere: string;
  studioInsertSectionTitle: string;
  studioEmptyTitle: string;
  studioEmptyDesc: string;
  studioAddFirstSection: string;
  studioBuildWithAi: string;
  studioPageSettings: string;
  studioClickToEditHint: string;
  studioThemeScope: string;
  studioThemeScopeGlobal: string;
  studioThemeScopePage: string;
  studioThemeDirtyTag: string;
  studioStyleShowSection: string;
  studioStyleBg: string;
  studioStyleText: string;
  studioStyleAccent: string;
  studioStyleAlign: string;
  studioStyleAlignDefault: string;
  studioStyleAlignLeft: string;
  studioStyleAlignCenter: string;
  studioStylePadding: string;
  studioStylePadCompact: string;
  studioStylePadNormal: string;
  studioStylePadSpacious: string;
  studioStyleReset: string;
  studioHiddenBadge: string;
  studioTitlePlaceholder: string;
  studioSectionCount: string;
  studioMoveUp: string;
  studioMoveDown: string;
  studioHide: string;
  studioShow: string;
  studioOpenLive: string;
  studioResetColor: string;
  studioThemeSaved: string;
  studioAiThemeBtn: string;
  studioChangePhoto: string;
  studioInlineHint: string;
  studioToggleLeftPanel: string;
  studioToggleRightPanel: string;
  // Media Library
  mediaOptimizeImage: string;
  mediaUploadFiles: string;
  mediaHideUpload: string;
  mediaS3Presigned: string;
  mediaLocalStorage: string;
  mediaDropHint: string;
  mediaUploading: string;
  mediaDropzoneTitle: string;
  mediaDropzoneS3Desc: string;
  mediaDropzoneLocalDesc: string;
  mediaAutoOptimizeLabel: string;
  mediaAutoOptimizeTooltip: string;
  mediaFolderPlaceholder: string;
  mediaSearchPlaceholder: string;
  mediaFilterAll: string;
  mediaFilterImages: string;
  mediaFilterDocs: string;
  mediaFilterVideo: string;
  mediaFilterAudio: string;
  mediaSortNewest: string;
  mediaSortOldest: string;
  mediaSortName: string;
  mediaSortLargest: string;
  mediaSelected: string;
  mediaSelectAll: string;
  mediaClear: string;
  mediaDeleteSelected: string;
  mediaEmptyFiltered: string;
  mediaEmptyDefault: string;
  mediaResetFilters: string;
  mediaDetails: string;
  mediaDelete: string;
  mediaCopy: string;
  mediaCopyMarkdown: string;
  mediaOpen: string;
  mediaUsedIn: string;
  mediaScanningUsages: string;
  mediaNotReferenced: string;
  mediaAltText: string;
  mediaAltPlaceholder: string;
  mediaCaption: string;
  mediaCaptionPlaceholder: string;
  mediaSaveMetadata: string;
  mediaMetadataSaved: string;
  mediaAssetDetails: string;
  mediaColAsset: string;
  mediaColType: string;
  mediaColSize: string;
  mediaColStorage: string;
  mediaColUploaded: string;
  mediaColActions: string;
  // Site Themes
  themesTitle: string;
  themesSubtitle: string;
  themesAiDesigner: string;
  themesImportPreset: string;
  themesExportActive: string;
  themesCustomizeActive: string;
  themesActiveTheme: string;
  themesCustomized: string;
  themesLivePreview: string;
  themesCustomize: string;
  themesPreview: string;
  themesActivate: string;
  themesActive: string;
  themesCustom: string;
  themesSearchPlaceholder: string;
  themesEmpty: string;
  themesCatAll: string;
  themesCatEditorial: string;
  themesCatSaas: string;
  themesCatCommerce: string;
  themesCatCreative: string;
  themesCatCorporate: string;
  themesCatBlog: string;
  themesCatCustom: string;
  themesCustomizerTitle: string;
  themesReset: string;
  themesCancel: string;
  themesSaveDraft: string;
  themesActivateAndSave: string;
  themesSaveAndApply: string;
  themesPrimaryAccent: string;
  themesCanvas: string;
  themesSurface: string;
  themesCornerRadius: string;
  themesFontPairing: string;
  themesColorMode: string;
  themesHeaderStyle: string;
  themesCardStyle: string;
  themesHeroLayout: string;
  themesSectionLayout: string;
  themesSettingsTitle: string;
  themesLiveSync: string;
  themesConnecting: string;
  themesOpenTab: string;
  themesDesktop: string;
  themesTablet: string;
  themesMobile: string;
  themesHomeRoute: string;
  themesBlogRoute: string;
  themesImportTitle: string;
  themesImportOk: string;
  themesImportInfo: string;
  themesImportChooseFile: string;
  themesImportActivateLabel: string;
  themesAiModalTitle: string;
  themesAiGenerate: string;
  themesAiInfo: string;
  themesActivateThemeBtn: string;
  // Document Editor
  editorBack: string;
  editorPublished: string;
  editorScheduled: string;
  editorDraft: string;
  editorUnsaved: string;
  editorReadOnly: string;
  editorCopyFrom: string;
  editorAiAssist: string;
  editorAiBuildSections: string;
  editorAiWriteContent: string;
  editorAiGenerateSeo: string;
  editorAiSummarize: string;
  editorHistory: string;
  editorDuplicate: string;
  editorSplitPreview: string;
  editorHidePreview: string;
  editorView: string;
  editorPreviewDraft: string;
  editorDelete: string;
  editorMoveToTrash: string;
  editorSaveDraft: string;
  editorPublish: string;
  editorSave: string;
  editorLivePreview: string;
  editorVisualSync: string;
  editorClickToEdit: string;
  editorBrowse: string;
  editorPublishing: string;
  editorScheduleLabel: string;
  editorDue: string;
  editorClear: string;
  editorProperties: string;
  editorDocumentInfo: string;
  editorCreated: string;
  editorUpdated: string;
  editorNotes: string;
  editorNotesOpen: string;
  editorNotesAll: string;
  editorNotesPlaceholder: string;
  editorAddNote: string;
  editorNoNotes: string;
  editorSeoTitle: string;
  editorVersionHistory: string;
  editorNoRevisions: string;
  editorRestore: string;
  editorAiWriterTitle: string;
  editorAiBlocksTitle: string;
  editorAiMode: string;
  editorAiTopic: string;
  editorAiTone: string;
  editorAiLength: string;
  editorAiApply: string;
  editorAiReplace: string;
  editorAiAppend: string;
  editorAiPageBrief: string;
  editorAiSectionsInclude: string;
  editorAiGenerateSections: string;
}

const EN_DICT: AdminDictionary = {
  quickJump: 'Quick jump...',
  viewSite: 'View Site',
  appearance: 'Appearance',
  appearanceTooltip: 'Customize Admin Appearance',
  securitySessions: 'Security & Sessions',
  changePassword: 'Change Password',
  signOut: 'Sign Out',
  simpleMode: 'Simple Mode',
  developerMode: 'Developer Mode',
  developerModeHint: 'Show advanced tools (Content Types, API, Webhooks, System)',
  dashboard: 'Dashboard',
  contentGroup: 'Content',
  designMediaGroup: 'Design & Media',
  settingsTeamGroup: 'Settings & Team',
  developerGroup: 'Developer Tools',
  pages: 'Pages',
  posts: 'Posts',
  siteThemes: 'Themes & Design',
  mediaLibrary: 'Media Library',
  menus: 'Navigation Menus',
  forms: 'Forms',
  siteSettings: 'Site Settings',
  users: 'Team & Users',
  contentTypes: 'Content Types',
  roles: 'Roles & Permissions',
  redirects: 'Redirects',
  systemBackup: 'System & Backup',
  activityLog: 'Activity Log',
  apiKeys: 'API Keys',
  apiExplorer: 'API Explorer',
  webhooks: 'Webhooks',
  emailSmtp: 'Email / SMTP',
  overviewTitle: 'Overview',
  overviewSubtitle:
    'Manage your website pages, themes, media, and daily updates in one place.',
  refresh: 'Refresh',
  newPrefix: 'New',
  published: 'published',
  draft: 'draft',
  stored: 'stored',
  analyticsTitle: 'Privacy-First Site Analytics',
  cookieless: 'Cookieless',
  pageviews: 'Pageviews',
  formSubmits: 'Form Submits',
  activePages: 'Active Pages',
  topLocale: 'Top Locale',
  draftsQueueTitle: 'Drafts & Scheduled Queue',
  recentActivityTitle: 'Recent Activity',
  viewAll: 'View all →',
  edit: 'Edit',
  publishDue: 'Publish Due',
  noDrafts: 'All caught up — no pending drafts or scheduled items.',
  noActivity: 'No activity recorded yet.',
  onboardingTitle: 'Quick Start Guide',
  onboardingSubtitle:
    'Follow these 4 simple steps to launch your website — no coding needed.',
  onboardingDoneSubtitle:
    'Great job! All setup steps are complete. Your website is ready to share.',
  onboardingProgress: 'completed',
  onboardingDismiss: 'Hide guide',
  onboardingShowGuide: 'Setup Guide',
  step1Title: 'Complete Site Identity',
  step1Desc: 'Set your website name, tagline, and footer text.',
  step1Cta: 'Edit Settings',
  step2Title: 'Choose & Customize Theme',
  step2Desc: 'Pick a visual theme, colors, fonts, and layout with live preview.',
  step2Cta: 'Open Themes',
  step3Title: 'Create & Publish Homepage',
  step3Desc: 'Add your hero banner, features, pricing, or call-to-action sections.',
  step3Cta: 'Open Pages',
  step4Title: 'Upload Logo & Photos',
  step4Desc: 'Upload images once and reuse them anywhere across your website.',
  step4Cta: 'Open Media',
  openLiveSite: 'View Live Site',
  stepDone: 'Done',
  starterButton: 'Business Starters',
  starterBannerTitle: 'Start faster with a 1-click business template',
  starterBannerDesc:
    'No blank page needed — pick Company Profile, SaaS/POS, Cafe/F&B, or Portfolio to fill your homepage, theme, and sample post automatically.',
  starterBannerCta: 'Choose Template',
  // Dashboard analytics & collection singular names
  dailyPageviews: 'Daily pageviews',
  peakPerDay: 'Peak',
  topPages: 'Top Pages',
  noVisitsYet: 'No visits yet',
  topReferrers: 'Top Referrers',
  noReferrersYet: 'No referrers yet',
  locales: 'Locales',
  devices: 'Devices',
  updatedPrefix: 'Updated',
  scheduledPrefix: 'Scheduled',
  dueNowPrefix: 'Due now',
  pageSingular: 'Page',
  postSingular: 'Post',
  // Collection List
  colCreatePrefix: 'Create',
  colExport: 'Export',
  colImport: 'Import',
  colSearchPlaceholder: 'Search documents...',
  colActive: 'Active',
  colTrash: 'Trash',
  colAll: 'All',
  colPublished: 'Published',
  colDraft: 'Draft',
  colScheduled: 'Scheduled',
  colColumns: 'Columns',
  colVisibleColumns: 'Visible Columns',
  colReset: 'Reset',
  colSaveView: 'Save View',
  colTable: 'Table',
  colGrid: 'Grid',
  colKanban: 'Kanban',
  colStatus: 'Status',
  colActions: 'Actions',
  colDeletedAt: 'Deleted At',
  colHomepage: 'Homepage',
  colRestore: 'Restore',
  colDelete: 'Delete',
  colDeletePermanently: 'Delete Permanently',
  colPublish: 'Publish',
  colSetDraft: 'Set Draft',
  colNoDocs: 'No documents found',
  colGroupBy: 'Group by:',
  colViews: 'Views:',
  colEdit: 'Edit',
  colDuplicate: 'Duplicate',
  // Menus View
  menusSubtitle:
    'Build role-aware dynamic menus for both the Admin Sidebar and public frontend navigation.',
  menusSimpleSubtitle:
    'Choose the navigation links shown in the header and footer of your public website.',
  menusSeedDefaults: 'Seed Default Menus',
  menusNewMenu: 'New Menu',
  menusColName: 'Name',
  menusColSlug: 'Slug',
  menusColLocation: 'Location',
  menusColItems: 'Items',
  menusColActive: 'Active',
  menusColActions: 'Actions',
  menusLocationFrontend: 'Public Website',
  menusLocationAdmin: 'Admin Sidebar',
  menusEditMenu: 'Edit Menu',
  menusSaveMenu: 'Save Menu',
  menusMenuName: 'Menu Name',
  menusActive: 'Active',
  menusItemsHeading: 'Menu Links',
  menusAddLink: 'Add Link',
  menusAddGroup: 'Add Group',
  menusQuickPickPage: 'Pick a page (optional)...',
  menusLabelPlaceholder: 'Link label (e.g. About)',
  menusUrlPlaceholder: '/#pricing, /about, or https://...',
  menusOpenNewTab: 'Open in new tab',
  menusEmptyItems: 'No menu links yet. Click "Add Link" above to add one.',
  menusTopLevelSuffix: 'link(s)',
  menusHomeOption: 'Home (/)',
  menusPostsOption: 'All Posts (/posts)',
  menusTypeCustom: 'Link / URL',
  menusTypeCollection: 'Collection',
  menusTypeGroup: 'Group Header',
  // Visual Page Studio
  studioOpenBtn: 'Visual Studio',
  studioFormBtn: 'Form Editor',
  studioTabSections: 'Sections',
  studioTabTheme: 'Theme',
  studioTabContent: 'Content',
  studioTabStyle: 'Style',
  studioTabAi: 'AI',
  studioAiEditTitle: 'Edit This Section',
  studioAiEditPromptLabel: 'What would you like to change?',
  studioAiEditPlaceholder:
    'e.g. Make the headline punchier and switch to a dark navy palette...',
  studioAiToneLabel: 'Tone',
  studioAiApplyBtn: 'Apply AI Edit',
  studioAiSuggestionsTitle: 'Quick Ideas',
  studioAiInsertTitle: 'Insert New Section Below',
  studioAiInsertPlaceholder:
    'e.g. Add a 3-column pricing table or customer FAQ...',
  studioAiInsertBtn: 'Insert with AI',
  studioAiEditSectionTooltip: 'Edit with AI',
  studioAiSuccess: 'Section updated by AI',
  studioAiInserted: 'New section inserted below',
  studioAiUndoBtn: 'Undo',
  studioAddSection: 'Add Section',
  studioAddHere: 'Add section here',
  studioInsertSectionTitle: 'Choose a Section to Add',
  studioEmptyTitle: 'Your page is empty',
  studioEmptyDesc:
    'Add your first section below or let AI draft the full page structure for you.',
  studioAddFirstSection: 'Add First Section',
  studioBuildWithAi: 'Build with AI',
  studioPageSettings: 'Page Settings',
  studioClickToEditHint:
    'Click any section on the canvas (or in the left list) to edit its text, photos, and colors.',
  studioThemeScope: 'Apply theme to',
  studioThemeScopeGlobal: 'Entire Website',
  studioThemeScopePage: 'This Page Only',
  studioThemeDirtyTag: 'Theme unsaved',
  studioStyleShowSection: 'Show section on website',
  studioStyleBg: 'Background Color',
  studioStyleText: 'Text Color',
  studioStyleAccent: 'Button / Accent Color',
  studioStyleAlign: 'Alignment',
  studioStyleAlignDefault: 'Default',
  studioStyleAlignLeft: 'Left',
  studioStyleAlignCenter: 'Center',
  studioStylePadding: 'Vertical Spacing',
  studioStylePadCompact: 'Compact',
  studioStylePadNormal: 'Normal',
  studioStylePadSpacious: 'Spacious',
  studioStyleReset: 'Reset Section Style',
  studioHiddenBadge: 'Hidden',
  studioTitlePlaceholder: 'Page title...',
  studioSectionCount: 'section(s)',
  studioMoveUp: 'Move up',
  studioMoveDown: 'Move down',
  studioHide: 'Hide',
  studioShow: 'Show',
  studioOpenLive: 'Live',
  studioResetColor: 'Clear',
  studioThemeSaved: 'Theme changes saved',
  studioAiThemeBtn: 'AI Design Theme',
  studioChangePhoto: 'Change Photo',
  studioInlineHint:
    'Tip: Click any headline, text, or photo directly on the canvas to edit in place.',
  studioToggleLeftPanel: 'Toggle sections & theme panel',
  studioToggleRightPanel: 'Toggle inspector panel',
  // Media Library
  mediaOptimizeImage: 'Optimize Image',
  mediaUploadFiles: 'Upload Files',
  mediaHideUpload: 'Hide Upload',
  mediaS3Presigned: 'S3 Presigned',
  mediaLocalStorage: 'Local Storage',
  mediaDropHint: 'Drop files below or browse from your computer',
  mediaUploading: 'Uploading',
  mediaDropzoneTitle: 'Click or drag files here to upload',
  mediaDropzoneS3Desc: 'Uploads directly from browser to S3-compatible storage',
  mediaDropzoneLocalDesc: 'Stored safely on local disk via CMS API',
  mediaAutoOptimizeLabel: 'Auto-optimize > 1.5 MB',
  mediaAutoOptimizeTooltip:
    'Automatically shrinks JPEG/PNG/WebP photos over 1.5 MB to fast WebP before uploading',
  mediaFolderPlaceholder: 'Optional folder (e.g. blog/2026)',
  mediaSearchPlaceholder: 'Search filename, alt, caption...',
  mediaFilterAll: 'All',
  mediaFilterImages: 'Images',
  mediaFilterDocs: 'Docs',
  mediaFilterVideo: 'Video',
  mediaFilterAudio: 'Audio',
  mediaSortNewest: 'Newest first',
  mediaSortOldest: 'Oldest first',
  mediaSortName: 'Name A–Z',
  mediaSortLargest: 'Largest first',
  mediaSelected: 'selected',
  mediaSelectAll: 'Select all',
  mediaClear: 'Clear',
  mediaDeleteSelected: 'Delete Selected',
  mediaEmptyFiltered: 'No assets match your current filters',
  mediaEmptyDefault: 'No media assets uploaded yet',
  mediaResetFilters: 'Reset Filters',
  mediaDetails: 'Details',
  mediaDelete: 'Delete',
  mediaCopy: 'Copy',
  mediaCopyMarkdown: 'Copy Markdown Snippet',
  mediaOpen: 'Open',
  mediaUsedIn: 'Used In',
  mediaScanningUsages: 'Scanning documents and settings...',
  mediaNotReferenced: 'Not referenced in any document',
  mediaAltText: 'Alt Text',
  mediaAltPlaceholder: 'Describe this image for accessibility',
  mediaCaption: 'Caption',
  mediaCaptionPlaceholder: 'Optional caption shown below images',
  mediaSaveMetadata: 'Save Metadata',
  mediaMetadataSaved: 'Metadata Saved',
  mediaAssetDetails: 'Asset Details',
  mediaColAsset: 'Asset',
  mediaColType: 'Type',
  mediaColSize: 'Size',
  mediaColStorage: 'Storage',
  mediaColUploaded: 'Uploaded',
  mediaColActions: 'Actions',
  // Site Themes
  themesTitle: 'Site Themes',
  themesSubtitle:
    'Switch your public website theme in one click without changing pages, posts, or blocks.',
  themesAiDesigner: 'AI Theme Designer',
  themesImportPreset: 'Import Preset',
  themesExportActive: 'Export Active',
  themesCustomizeActive: 'Customize Active',
  themesActiveTheme: 'Active Theme',
  themesCustomized: 'Customized',
  themesLivePreview: 'Live Preview',
  themesCustomize: 'Customize',
  themesPreview: 'Preview',
  themesActivate: 'Activate',
  themesActive: 'Active',
  themesCustom: 'Custom',
  themesSearchPlaceholder: 'Search themes...',
  themesEmpty: 'No themes match your filter.',
  themesCatAll: 'All',
  themesCatEditorial: 'Editorial',
  themesCatSaas: 'SaaS',
  themesCatCommerce: 'Commerce',
  themesCatCreative: 'Creative',
  themesCatCorporate: 'Corporate',
  themesCatBlog: 'Blog',
  themesCatCustom: 'Custom',
  themesCustomizerTitle: 'Live Customizer',
  themesReset: 'Reset',
  themesCancel: 'Cancel',
  themesSaveDraft: 'Save Draft',
  themesActivateAndSave: 'Activate & Save',
  themesSaveAndApply: 'Save & Apply',
  themesPrimaryAccent: 'Primary Accent',
  themesCanvas: 'Canvas',
  themesSurface: 'Surface',
  themesCornerRadius: 'Corner Radius',
  themesFontPairing: 'Font Pairing',
  themesColorMode: 'Color Mode',
  themesHeaderStyle: 'Header Style',
  themesCardStyle: 'Card Style',
  themesHeroLayout: 'Hero Layout',
  themesSectionLayout: 'Section Structure / Layout',
  themesSettingsTitle: 'Theme Settings',
  themesLiveSync: 'Live Sync',
  themesConnecting: 'Connecting...',
  themesOpenTab: 'Open Tab ↗',
  themesDesktop: 'Desktop',
  themesTablet: 'Tablet',
  themesMobile: 'Mobile',
  themesHomeRoute: 'Home /',
  themesBlogRoute: 'Blog /posts',
  themesImportTitle: 'Import Theme Preset JSON',
  themesImportOk: 'Import Preset',
  themesImportInfo:
    'Paste a JSON preset exported from rvcms Themes or select a .json file.',
  themesImportChooseFile: 'Choose JSON File',
  themesImportActivateLabel: 'Activate theme immediately after import',
  themesAiModalTitle: 'AI Theme Designer',
  themesAiGenerate: 'Generate Theme',
  themesAiInfo:
    'Describe your brand personality and AI will propose colors, typography, header, hero, and section layout directly inside the Customizer.',
  themesActivateThemeBtn: 'Activate Theme',
  // Document Editor
  editorBack: 'Back',
  editorPublished: 'Published',
  editorScheduled: 'Scheduled',
  editorDraft: 'Draft',
  editorUnsaved: 'Unsaved',
  editorReadOnly: 'Read-only',
  editorCopyFrom: 'Copy from',
  editorAiAssist: 'AI Assist',
  editorAiBuildSections: 'Build Page Sections...',
  editorAiWriteContent: 'Write / Improve Content...',
  editorAiGenerateSeo: 'Generate SEO Meta',
  editorAiSummarize: 'Summarize Excerpt',
  editorHistory: 'History',
  editorDuplicate: 'Duplicate',
  editorSplitPreview: 'Split Preview',
  editorHidePreview: 'Hide Preview',
  editorView: 'View',
  editorPreviewDraft: 'Preview Draft',
  editorDelete: 'Delete',
  editorMoveToTrash: 'Move to Trash',
  editorSaveDraft: 'Save Draft',
  editorPublish: 'Publish',
  editorSave: 'Save',
  editorLivePreview: 'Live Preview',
  editorVisualSync: 'Visual Sync',
  editorClickToEdit: 'Click to Edit',
  editorBrowse: 'Browse',
  editorPublishing: 'Publishing',
  editorScheduleLabel: 'Schedule Publish (optional)',
  editorDue: 'Due',
  editorClear: 'Clear',
  editorProperties: 'Properties',
  editorDocumentInfo: 'Document Info',
  editorCreated: 'Created',
  editorUpdated: 'Updated',
  editorNotes: 'Editorial Notes',
  editorNotesOpen: 'Open',
  editorNotesAll: 'All',
  editorNotesPlaceholder: 'Leave an internal review note...',
  editorAddNote: 'Add Note',
  editorNoNotes: 'No notes yet.',
  editorSeoTitle: 'SEO & Social Preview',
  editorVersionHistory: 'Version History',
  editorNoRevisions: 'No revisions recorded yet',
  editorRestore: 'Restore',
  editorAiWriterTitle: 'AI Rich Text Writer',
  editorAiBlocksTitle: 'AI Page Section Builder',
  editorAiMode: 'Mode',
  editorAiTopic: 'Topic / Instructions',
  editorAiTone: 'Tone',
  editorAiLength: 'Length',
  editorAiApply: 'Apply to Editor',
  editorAiReplace: 'Replace',
  editorAiAppend: 'Append',
  editorAiPageBrief: 'Page Brief / Prompt',
  editorAiSectionsInclude: 'Sections to Include (optional)',
  editorAiGenerateSections: 'Generate Sections',
};

const ID_DICT: AdminDictionary = {
  quickJump: 'Cari cepat...',
  viewSite: 'Lihat Website',
  appearance: 'Tampilan Admin',
  appearanceTooltip: 'Sesuaikan Tampilan Admin',
  securitySessions: 'Keamanan & Sesi',
  changePassword: 'Ubah Password',
  signOut: 'Keluar',
  simpleMode: 'Mode Sederhana',
  developerMode: 'Mode Developer',
  developerModeHint: 'Tampilkan alat teknis (Content Types, API, Webhooks, Sistem)',
  dashboard: 'Beranda',
  contentGroup: 'Konten',
  designMediaGroup: 'Tampilan & Media',
  settingsTeamGroup: 'Pengaturan & Tim',
  developerGroup: 'Alat Developer',
  pages: 'Halaman',
  posts: 'Artikel',
  siteThemes: 'Tema & Tampilan',
  mediaLibrary: 'Galeri Media',
  menus: 'Menu Navigasi',
  forms: 'Formulir',
  siteSettings: 'Pengaturan Website',
  users: 'Tim & Pengguna',
  contentTypes: 'Content Types',
  roles: 'Role & Hak Akses',
  redirects: 'Redirects',
  systemBackup: 'Sistem & Backup',
  activityLog: 'Riwayat Aktivitas',
  apiKeys: 'API Keys',
  apiExplorer: 'API Explorer',
  webhooks: 'Webhooks',
  emailSmtp: 'Email / SMTP',
  overviewTitle: 'Ringkasan',
  overviewSubtitle:
    'Kelola halaman, tema, galeri foto, dan pembaruan website Anda dari satu tempat.',
  refresh: 'Muat Ulang',
  newPrefix: 'Buat',
  published: 'tayang',
  draft: 'draf',
  stored: 'terpakai',
  analyticsTitle: 'Statistik Pengunjung',
  cookieless: 'Tanpa Cookie',
  pageviews: 'Kunjungan',
  formSubmits: 'Pesan Masuk',
  activePages: 'Halaman Aktif',
  topLocale: 'Bahasa Utama',
  draftsQueueTitle: 'Antrean Draf & Terjadwal',
  recentActivityTitle: 'Aktivitas Terbaru',
  viewAll: 'Lihat semua →',
  edit: 'Edit',
  publishDue: 'Terbitkan Sekarang',
  noDrafts: 'Semua rapi — tidak ada draf atau jadwal yang menunggu.',
  noActivity: 'Belum ada aktivitas yang tercatat.',
  onboardingTitle: 'Panduan Mulai Cepat',
  onboardingSubtitle:
    'Ikuti 4 langkah mudah ini untuk meluncurkan website Anda — tanpa coding.',
  onboardingDoneSubtitle:
    'Mantap! Semua langkah dasar sudah selesai dan website Anda siap dibagikan.',
  onboardingProgress: 'selesai',
  onboardingDismiss: 'Sembunyikan',
  onboardingShowGuide: 'Panduan Setup',
  step1Title: 'Isi Identitas Website',
  step1Desc: 'Atur nama bisnis/website, slogan, dan teks footer Anda.',
  step1Cta: 'Atur Identitas',
  step2Title: 'Pilih & Sesuaikan Tema',
  step2Desc: 'Pilih desain visual, warna, font, dan tata letak dengan pratinjau langsung.',
  step2Cta: 'Pilih Tema',
  step3Title: 'Buat & Terbitkan Halaman Utama',
  step3Desc: 'Susun bagian hero, keunggulan, harga, atau tombol ajakan di beranda.',
  step3Cta: 'Buka Halaman',
  step4Title: 'Unggah Logo & Foto',
  step4Desc: 'Simpan aset gambar di Galeri Media agar mudah dipakai di semua halaman.',
  step4Cta: 'Buka Galeri',
  openLiveSite: 'Lihat Website Live',
  stepDone: 'Selesai',
  starterButton: 'Template Bisnis',
  starterBannerTitle: 'Mulai lebih cepat dengan 1-klik template bisnis',
  starterBannerDesc:
    'Tidak perlu mulai dari kosong — pilih Company Profile, SaaS/POS, Cafe/F&B, atau Portfolio untuk langsung mengisi beranda, tema, dan artikel contoh.',
  starterBannerCta: 'Pilih Template',
  // Dashboard analytics & collection singular names
  dailyPageviews: 'Kunjungan harian',
  peakPerDay: 'Puncak',
  topPages: 'Halaman Terpopuler',
  noVisitsYet: 'Belum ada kunjungan',
  topReferrers: 'Sumber Pengunjung',
  noReferrersYet: 'Belum ada sumber pengunjung',
  locales: 'Bahasa',
  devices: 'Perangkat',
  updatedPrefix: 'Diperbarui',
  scheduledPrefix: 'Terjadwal',
  dueNowPrefix: 'Jatuh tempo',
  pageSingular: 'Halaman',
  postSingular: 'Artikel',
  // Collection List
  colCreatePrefix: 'Buat',
  colExport: 'Ekspor',
  colImport: 'Impor',
  colSearchPlaceholder: 'Cari dokumen...',
  colActive: 'Aktif',
  colTrash: 'Sampah',
  colAll: 'Semua',
  colPublished: 'Tayang',
  colDraft: 'Draf',
  colScheduled: 'Terjadwal',
  colColumns: 'Kolom',
  colVisibleColumns: 'Kolom Ditampilkan',
  colReset: 'Reset',
  colSaveView: 'Simpan Filter',
  colTable: 'Tabel',
  colGrid: 'Kartu',
  colKanban: 'Kanban',
  colStatus: 'Status',
  colActions: 'Aksi',
  colDeletedAt: 'Dihapus Pada',
  colHomepage: 'Beranda',
  colRestore: 'Pulihkan',
  colDelete: 'Hapus',
  colDeletePermanently: 'Hapus Permanen',
  colPublish: 'Terbitkan',
  colSetDraft: 'Jadikan Draf',
  colNoDocs: 'Belum ada dokumen',
  colGroupBy: 'Kelompokkan:',
  colViews: 'Filter:',
  colEdit: 'Edit',
  colDuplicate: 'Duplikat',
  // Menus View
  menusSubtitle:
    'Kelola menu dinamis berbasis role untuk Sidebar Admin dan navigasi website publik.',
  menusSimpleSubtitle:
    'Atur link navigasi yang tampil di bagian header dan footer website Anda.',
  menusSeedDefaults: 'Buat Menu Default',
  menusNewMenu: 'Menu Baru',
  menusColName: 'Nama',
  menusColSlug: 'Slug',
  menusColLocation: 'Lokasi',
  menusColItems: 'Jumlah Link',
  menusColActive: 'Aktif',
  menusColActions: 'Aksi',
  menusLocationFrontend: 'Website Publik',
  menusLocationAdmin: 'Sidebar Admin',
  menusEditMenu: 'Edit Menu',
  menusSaveMenu: 'Simpan Menu',
  menusMenuName: 'Nama Menu',
  menusActive: 'Aktif',
  menusItemsHeading: 'Daftar Link Menu',
  menusAddLink: 'Tambah Link',
  menusAddGroup: 'Tambah Grup',
  menusQuickPickPage: 'Pilih halaman (opsional)...',
  menusLabelPlaceholder: 'Nama link (mis. Harga, Tentang)',
  menusUrlPlaceholder: '/#harga, /tentang, atau https://...',
  menusOpenNewTab: 'Buka di tab baru',
  menusEmptyItems: 'Belum ada link menu. Klik "Tambah Link" di atas.',
  menusTopLevelSuffix: 'link',
  menusHomeOption: 'Beranda (/)',
  menusPostsOption: 'Semua Artikel (/posts)',
  menusTypeCustom: 'Link / URL',
  menusTypeCollection: 'Koleksi',
  menusTypeGroup: 'Grup Header',
  // Visual Page Studio
  studioOpenBtn: 'Visual Studio',
  studioFormBtn: 'Editor Form',
  studioTabSections: 'Seksi',
  studioTabTheme: 'Tema',
  studioTabContent: 'Konten',
  studioTabStyle: 'Gaya',
  studioTabAi: 'AI',
  studioAiEditTitle: 'Edit Seksi Ini',
  studioAiEditPromptLabel: 'Apa yang ingin Anda ubah?',
  studioAiEditPlaceholder:
    'Mis. buat judul lebih tajam dan ganti warna jadi gelap elegan...',
  studioAiToneLabel: 'Gaya Bahasa',
  studioAiApplyBtn: 'Terapkan Edit AI',
  studioAiSuggestionsTitle: 'Ide Cepat',
  studioAiInsertTitle: 'Sisipkan Seksi Baru di Bawah',
  studioAiInsertPlaceholder:
    'Mis. tambah tabel harga 3 paket atau FAQ pelanggan...',
  studioAiInsertBtn: 'Sisipkan dengan AI',
  studioAiEditSectionTooltip: 'Edit dengan AI',
  studioAiSuccess: 'Seksi diperbarui oleh AI',
  studioAiInserted: 'Seksi baru disisipkan di bawah',
  studioAiUndoBtn: 'Batalkan',
  studioAddSection: 'Tambah Seksi',
  studioAddHere: 'Tambah seksi di sini',
  studioInsertSectionTitle: 'Pilih Seksi untuk Ditambahkan',
  studioEmptyTitle: 'Halaman ini masih kosong',
  studioEmptyDesc:
    'Tambahkan seksi pertama Anda di bawah atau biarkan AI menyusun seluruh struktur halaman.',
  studioAddFirstSection: 'Tambah Seksi Pertama',
  studioBuildWithAi: 'Susun dengan AI',
  studioPageSettings: 'Pengaturan Halaman',
  studioClickToEditHint:
    'Klik seksi mana saja di canvas (atau di daftar kiri) untuk mengubah teks, foto, dan warna.',
  studioThemeScope: 'Terapkan tema ke',
  studioThemeScopeGlobal: 'Seluruh Website',
  studioThemeScopePage: 'Halaman Ini Saja',
  studioThemeDirtyTag: 'Tema belum disimpan',
  studioStyleShowSection: 'Tampilkan seksi di website',
  studioStyleBg: 'Warna Latar Seksi',
  studioStyleText: 'Warna Teks',
  studioStyleAccent: 'Warna Tombol / Aksen',
  studioStyleAlign: 'Perataan Teks',
  studioStyleAlignDefault: 'Bawaan',
  studioStyleAlignLeft: 'Kiri',
  studioStyleAlignCenter: 'Tengah',
  studioStylePadding: 'Jarak Vertikal',
  studioStylePadCompact: 'Ringkas',
  studioStylePadNormal: 'Normal',
  studioStylePadSpacious: 'Lega',
  studioStyleReset: 'Reset Gaya Seksi',
  studioHiddenBadge: 'Tersembunyi',
  studioTitlePlaceholder: 'Judul halaman...',
  studioSectionCount: 'seksi',
  studioMoveUp: 'Geser ke atas',
  studioMoveDown: 'Geser ke bawah',
  studioHide: 'Sembunyikan',
  studioShow: 'Tampilkan',
  studioOpenLive: 'Live',
  studioResetColor: 'Hapus',
  studioThemeSaved: 'Perubahan tema disimpan',
  studioAiThemeBtn: 'AI Desain Tema',
  studioChangePhoto: 'Ganti Foto',
  studioInlineHint:
    'Tips: Klik judul, teks, atau foto langsung di canvas untuk mengedit di tempat.',
  studioToggleLeftPanel: 'Buka/tutup panel seksi & tema',
  studioToggleRightPanel: 'Buka/tutup panel pengaturan',
  // Media Library
  mediaOptimizeImage: 'Optimasi Gambar',
  mediaUploadFiles: 'Unggah File',
  mediaHideUpload: 'Tutup Unggahan',
  mediaS3Presigned: 'S3 Presigned',
  mediaLocalStorage: 'Penyimpanan Lokal',
  mediaDropHint: 'Seret file ke area di bawah atau pilih dari perangkat',
  mediaUploading: 'Mengunggah',
  mediaDropzoneTitle: 'Klik atau seret file ke sini untuk mengunggah',
  mediaDropzoneS3Desc: 'Diunggah langsung dari browser ke penyimpanan S3',
  mediaDropzoneLocalDesc: 'Disimpan aman di disk lokal melalui API CMS',
  mediaAutoOptimizeLabel: 'Optimasi otomatis > 1.5 MB',
  mediaAutoOptimizeTooltip:
    'Otomatis mengecilkan foto JPEG/PNG/WebP di atas 1.5 MB ke WebP sebelum diunggah',
  mediaFolderPlaceholder: 'Folder opsional (mis. blog/2026)',
  mediaSearchPlaceholder: 'Cari nama file, alt, keterangan...',
  mediaFilterAll: 'Semua',
  mediaFilterImages: 'Gambar',
  mediaFilterDocs: 'Dokumen',
  mediaFilterVideo: 'Video',
  mediaFilterAudio: 'Audio',
  mediaSortNewest: 'Terbaru',
  mediaSortOldest: 'Terlama',
  mediaSortName: 'Nama A–Z',
  mediaSortLargest: 'Terbesar',
  mediaSelected: 'dipilih',
  mediaSelectAll: 'Pilih semua',
  mediaClear: 'Batal',
  mediaDeleteSelected: 'Hapus Terpilih',
  mediaEmptyFiltered: 'Tidak ada aset yang cocok dengan filter',
  mediaEmptyDefault: 'Belum ada file media yang diunggah',
  mediaResetFilters: 'Reset Filter',
  mediaDetails: 'Detail',
  mediaDelete: 'Hapus',
  mediaCopy: 'Salin',
  mediaCopyMarkdown: 'Salin Kode Markdown',
  mediaOpen: 'Buka',
  mediaUsedIn: 'Dipakai Di',
  mediaScanningUsages: 'Memindai halaman dan pengaturan...',
  mediaNotReferenced: 'Belum dipakai di halaman mana pun',
  mediaAltText: 'Teks Alt',
  mediaAltPlaceholder: 'Jelaskan isi gambar untuk aksesibilitas & SEO',
  mediaCaption: 'Keterangan',
  mediaCaptionPlaceholder: 'Keterangan opsional di bawah gambar',
  mediaSaveMetadata: 'Simpan Metadata',
  mediaMetadataSaved: 'Metadata Tersimpan',
  mediaAssetDetails: 'Detail Aset',
  mediaColAsset: 'Aset',
  mediaColType: 'Tipe',
  mediaColSize: 'Ukuran',
  mediaColStorage: 'Lokasi',
  mediaColUploaded: 'Diunggah',
  mediaColActions: 'Aksi',
  // Site Themes
  themesTitle: 'Tema & Tampilan',
  themesSubtitle:
    'Ganti tema website publik dalam satu klik tanpa mengubah halaman, artikel, atau blok.',
  themesAiDesigner: 'AI Desain Tema',
  themesImportPreset: 'Impor Preset',
  themesExportActive: 'Ekspor Aktif',
  themesCustomizeActive: 'Sesuaikan Tema Aktif',
  themesActiveTheme: 'Tema Aktif',
  themesCustomized: 'Dikustomisasi',
  themesLivePreview: 'Pratinjau Langsung',
  themesCustomize: 'Sesuaikan',
  themesPreview: 'Pratinjau',
  themesActivate: 'Aktifkan',
  themesActive: 'Aktif',
  themesCustom: 'Kustom',
  themesSearchPlaceholder: 'Cari tema...',
  themesEmpty: 'Tidak ada tema yang cocok dengan filter.',
  themesCatAll: 'Semua',
  themesCatEditorial: 'Editorial',
  themesCatSaas: 'SaaS',
  themesCatCommerce: 'Toko',
  themesCatCreative: 'Kreatif',
  themesCatCorporate: 'Korporat',
  themesCatBlog: 'Blog',
  themesCatCustom: 'Kustom',
  themesCustomizerTitle: 'Kustomisasi Langsung',
  themesReset: 'Reset',
  themesCancel: 'Batal',
  themesSaveDraft: 'Simpan Draf',
  themesActivateAndSave: 'Aktifkan & Simpan',
  themesSaveAndApply: 'Simpan & Terapkan',
  themesPrimaryAccent: 'Warna Aksen',
  themesCanvas: 'Latar Utama',
  themesSurface: 'Latar Kartu',
  themesCornerRadius: 'Lengkungan Sudut',
  themesFontPairing: 'Pasangan Font',
  themesColorMode: 'Mode Warna',
  themesHeaderStyle: 'Gaya Header',
  themesCardStyle: 'Gaya Kartu',
  themesHeroLayout: 'Tata Letak Hero',
  themesSectionLayout: 'Struktur Seksi',
  themesSettingsTitle: 'Pengaturan Tema',
  themesLiveSync: 'Sinkron Langsung',
  themesConnecting: 'Menghubungkan...',
  themesOpenTab: 'Buka Tab ↗',
  themesDesktop: 'Desktop',
  themesTablet: 'Tablet',
  themesMobile: 'HP',
  themesHomeRoute: 'Beranda /',
  themesBlogRoute: 'Artikel /posts',
  themesImportTitle: 'Impor Preset Tema JSON',
  themesImportOk: 'Impor Preset',
  themesImportInfo:
    'Tempel JSON preset hasil ekspor dari Tema rvcms atau pilih file .json.',
  themesImportChooseFile: 'Pilih File JSON',
  themesImportActivateLabel: 'Aktifkan tema langsung setelah impor',
  themesAiModalTitle: 'AI Desain Tema',
  themesAiGenerate: 'Buat Tema',
  themesAiInfo:
    'Ceritakan karakter brand Anda dan AI akan mengusulkan warna, font, header, hero, dan tata letak langsung di Kustomisasi.',
  themesActivateThemeBtn: 'Aktifkan Tema',
  // Document Editor
  editorBack: 'Kembali',
  editorPublished: 'Tayang',
  editorScheduled: 'Terjadwal',
  editorDraft: 'Draf',
  editorUnsaved: 'Belum Disimpan',
  editorReadOnly: 'Hanya Baca',
  editorCopyFrom: 'Salin dari',
  editorAiAssist: 'Bantuan AI',
  editorAiBuildSections: 'Buat Seksi Halaman...',
  editorAiWriteContent: 'Tulis / Perbaiki Konten...',
  editorAiGenerateSeo: 'Buat Meta SEO',
  editorAiSummarize: 'Ringkas Cuplikan',
  editorHistory: 'Riwayat',
  editorDuplicate: 'Duplikat',
  editorSplitPreview: 'Pratinjau Split',
  editorHidePreview: 'Tutup Pratinjau',
  editorView: 'Lihat',
  editorPreviewDraft: 'Pratinjau Draf',
  editorDelete: 'Hapus',
  editorMoveToTrash: 'Pindah ke Sampah',
  editorSaveDraft: 'Simpan Draf',
  editorPublish: 'Terbitkan',
  editorSave: 'Simpan',
  editorLivePreview: 'Pratinjau Langsung',
  editorVisualSync: 'Sinkron Visual',
  editorClickToEdit: 'Klik untuk Edit',
  editorBrowse: 'Telusuri',
  editorPublishing: 'Penerbitan',
  editorScheduleLabel: 'Jadwalkan Terbit (opsional)',
  editorDue: 'Jadwal',
  editorClear: 'Hapus',
  editorProperties: 'Properti',
  editorDocumentInfo: 'Info Dokumen',
  editorCreated: 'Dibuat',
  editorUpdated: 'Diperbarui',
  editorNotes: 'Catatan Editor',
  editorNotesOpen: 'Terbuka',
  editorNotesAll: 'Semua',
  editorNotesPlaceholder: 'Tulis catatan tinjauan internal...',
  editorAddNote: 'Tambah Catatan',
  editorNoNotes: 'Belum ada catatan.',
  editorSeoTitle: 'Pratinjau SEO & Sosial',
  editorVersionHistory: 'Riwayat Versi',
  editorNoRevisions: 'Belum ada revisi tercatat',
  editorRestore: 'Pulihkan',
  editorAiWriterTitle: 'AI Penulis Artikel',
  editorAiBlocksTitle: 'AI Penyusun Seksi Halaman',
  editorAiMode: 'Mode',
  editorAiTopic: 'Topik / Instruksi',
  editorAiTone: 'Gaya Bahasa',
  editorAiLength: 'Panjang',
  editorAiApply: 'Terapkan ke Editor',
  editorAiReplace: 'Ganti',
  editorAiAppend: 'Tambahkan',
  editorAiPageBrief: 'Ringkasan / Prompt Halaman',
  editorAiSectionsInclude: 'Seksi yang Diinginkan (opsional)',
  editorAiGenerateSections: 'Buat Seksi',
};

export function getAdminDictionary(locale: AdminUiLocale): AdminDictionary {
  return locale === 'id' ? ID_DICT : EN_DICT;
}

export function resolveAdminMenuRoute(item: MenuItemNode): string {
  if (item.type === 'collection' && item.target) {
    return `/collections/${item.target}`;
  }
  if (item.type === 'global' && item.target) {
    return `/globals/${item.target}`;
  }
  if (item.type === 'system' && item.target) {
    return item.target;
  }
  if (item.type === 'custom' && item.target) {
    return item.openInNewTab || /^https?:\/\//i.test(item.target)
      ? `external:${item.target}`
      : item.target;
  }
  return `group:${item.id}`;
}

export function filterMenuNodesForMode(
  nodes: MenuItemNode[],
  mode: AdminStudioMode,
): MenuItemNode[] {
  if (mode === 'developer') return nodes;
  const result: MenuItemNode[] = [];
  for (const node of nodes) {
    if (node.type === 'group') {
      const nextChildren = filterMenuNodesForMode(node.children ?? [], mode);
      if (nextChildren.length > 0) {
        result.push({ ...node, children: nextChildren });
      }
      continue;
    }
    const route = resolveAdminMenuRoute(node);
    if (DEVELOPER_ONLY_ROUTES.has(route)) {
      continue;
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const nextChildren = filterMenuNodesForMode(node.children, mode);
      result.push({ ...node, children: nextChildren });
    } else {
      result.push(node);
    }
  }
  return result;
}

export function localizeSidebarLabel(
  target: string,
  fallbackLabel: string,
  locale: AdminUiLocale,
  mode: AdminStudioMode = 'developer',
): string {
  const t = getAdminDictionary(locale);
  const routeMap: Record<string, string> = {
    '/': t.dashboard,
    '/collections/pages': t.pages,
    '/collections/posts': t.posts,
    '/globals/site_settings': t.siteSettings,
    '/themes': t.siteThemes,
    '/media': t.mediaLibrary,
    '/menus': t.menus,
    '/forms': t.forms,
    '/users': t.users,
    '/content-types': t.contentTypes,
    '/roles': t.roles,
    '/redirects': t.redirects,
    '/system': t.systemBackup,
    '/activity': t.activityLog,
    '/api-keys': t.apiKeys,
    '/api-docs': t.apiExplorer,
    '/webhooks': t.webhooks,
    '/email': t.emailSmtp,
  };
  if (routeMap[target]) {
    return routeMap[target]!;
  }
  if (target.startsWith('group:')) {
    const normalized = fallbackLabel.trim().toLowerCase();
    if (normalized === 'collections' || normalized === 'content' || normalized === 'konten') {
      return t.contentGroup;
    }
    if (normalized === 'globals' || normalized === 'settings' || normalized === 'pengaturan') {
      return t.settingsTeamGroup;
    }
    if (normalized === 'system' || normalized === 'sistem') {
      return mode === 'simple' ? t.designMediaGroup : t.developerGroup;
    }
  }
  return fallbackLabel;
}

export function localizeCollectionLabel(
  slug: string,
  fallback: string,
  locale: AdminUiLocale,
  singular = false,
): string {
  const t = getAdminDictionary(locale);
  if (slug === 'pages') return singular ? t.pageSingular : t.pages;
  if (slug === 'posts') return singular ? t.postSingular : t.posts;
  return fallback;
}

export function localizeFieldColumnLabel(
  fieldName: string,
  fallbackLabel: string,
  locale: AdminUiLocale,
): string {
  const mapEn: Record<string, string> = {
    title: 'Title',
    name: 'Name',
    slug: 'URL / Slug',
    excerpt: 'Excerpt',
    summary: 'Summary',
    category: 'Category',
    updatedAt: 'Updated',
    createdAt: 'Created',
    deletedAt: 'Deleted',
    status: 'Status',
  };
  const mapId: Record<string, string> = {
    title: 'Judul',
    name: 'Nama',
    slug: 'URL / Slug',
    excerpt: 'Ringkasan',
    summary: 'Ringkasan',
    category: 'Kategori',
    updatedAt: 'Diperbarui',
    createdAt: 'Dibuat',
    deletedAt: 'Dihapus',
    status: 'Status',
  };
  const table = locale === 'id' ? mapId : mapEn;
  return table[fieldName] ?? fallbackLabel;
}

export interface AdminUiPrefsContextValue {
  locale: AdminUiLocale;
  setLocale: (next: AdminUiLocale) => void;
  studioMode: AdminStudioMode;
  setStudioMode: (next: AdminStudioMode) => void;
  isDeveloperMode: boolean;
  t: AdminDictionary;
}

const AdminUiPrefsContext = createContext<AdminUiPrefsContextValue | null>(null);

export function AdminUiPrefsProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AdminUiLocale>('en');
  const [studioMode, setStudioModeState] = useState<AdminStudioMode>('simple');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedLocale = localStorage.getItem(ADMIN_LOCALE_STORAGE_KEY);
      if (savedLocale === 'id' || savedLocale === 'en') {
        setLocaleState(savedLocale);
      }
      const savedMode = localStorage.getItem(ADMIN_STUDIO_MODE_STORAGE_KEY);
      if (savedMode === 'simple' || savedMode === 'developer') {
        setStudioModeState(savedMode);
      }
    } catch {
      // Ignore storage errors
    }

    const onStorage = (e: StorageEvent) => {
      if (
        e.key === ADMIN_LOCALE_STORAGE_KEY &&
        (e.newValue === 'id' || e.newValue === 'en')
      ) {
        setLocaleState(e.newValue);
      } else if (
        e.key === ADMIN_STUDIO_MODE_STORAGE_KEY &&
        (e.newValue === 'simple' || e.newValue === 'developer')
      ) {
        setStudioModeState(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setLocale = useCallback((next: AdminUiLocale) => {
    setLocaleState(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(ADMIN_LOCALE_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const setStudioMode = useCallback((next: AdminStudioMode) => {
    setStudioModeState(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(ADMIN_STUDIO_MODE_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const value = useMemo<AdminUiPrefsContextValue>(
    () => ({
      locale,
      setLocale,
      studioMode,
      setStudioMode,
      isDeveloperMode: studioMode === 'developer',
      t: getAdminDictionary(locale),
    }),
    [locale, setLocale, studioMode, setStudioMode],
  );

  return (
    <AdminUiPrefsContext.Provider value={value}>
      {children}
    </AdminUiPrefsContext.Provider>
  );
}

const DEFAULT_CONTEXT: AdminUiPrefsContextValue = {
  locale: 'en',
  setLocale: () => {},
  studioMode: 'simple',
  setStudioMode: () => {},
  isDeveloperMode: false,
  t: EN_DICT,
};

export function useAdminUiPrefs(): AdminUiPrefsContextValue {
  return useContext(AdminUiPrefsContext) ?? DEFAULT_CONTEXT;
}
