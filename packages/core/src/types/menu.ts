export type MenuLocation = 'admin' | 'frontend';

export type MenuItemType =
  | 'group'
  | 'collection'
  | 'global'
  | 'system'
  | 'custom';

export type MenuAccessVisibility = 'public' | 'authenticated' | 'roles';

export interface MenuItemNode {
  id: string;
  label: string;
  type: MenuItemType;
  target?: string;
  icon?: string;
  order?: number;
  openInNewTab?: boolean;
  badge?: string;
  description?: string;
  visibility?: MenuAccessVisibility;
  roles?: string[];
  children?: MenuItemNode[];
}

export interface ResolvedMenu {
  id: string;
  name: string;
  slug: string;
  location: MenuLocation;
  description?: string;
  items: MenuItemNode[];
}
