import {Routes} from '@angular/router';
import { LayoutComponent } from './layout';

export const routes: Routes = [
  {
    path: '',
    component: LayoutComponent,
    children: [
      { path: '', loadComponent: () => import('./home').then(m => m.HomeComponent) },
      { path: 'watch/:id', loadComponent: () => import('./watch').then(m => m.WatchComponent) },
      { path: 'shorts', loadComponent: () => import('./shorts').then(m => m.ShortsComponent) },
      { path: 'upload', loadComponent: () => import('./upload').then(m => m.UploadComponent) },
      { path: 'search', loadComponent: () => import('./search').then(m => m.SearchComponent) },
      { path: 'channel/:id', loadComponent: () => import('./channel').then(m => m.ChannelComponent) },
      { path: 'history', loadComponent: () => import('./history').then(m => m.HistoryComponent) },
      { path: 'your-videos', loadComponent: () => import('./your-videos').then(m => m.YourVideosComponent) },
      { path: 'subscriptions', loadComponent: () => import('./subscriptions').then(m => m.SubscriptionsComponent) }
    ]
  }
];
