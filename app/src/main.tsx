import { installGlobalEmptyTables } from './lib/globalEmptyTables';
import './global-empty-tables.css';
import { ChunkLoadRecovery, installChunkLoadRecovery } from './components/ui/ChunkLoadRecovery';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './auth/useAuth';
import { queryClient } from './lib/queryClient';
import './index.css';
import './order-detail-compact.css';
import './mobile-parts-builder-fix.css';
import './responsive-table-cards.css';
import './desktop-foundation.css';
import './desktop-core-pages.css';
import './mobile-approval-contrast.css';
import './desktop-sidebar-contrast.css';
import './desktop-supporting-pages.css';
import './desktop-typography-balance.css';
import './desktop-credit-dispatch-progress.css';
import './desktop-credit-customer-pages.css';
import './desktop-credit-dispatch-actions.css';
import './desktop-credit-dispatch-compact-review.css';
import './desktop-approval-queue-fit.css';
import './desktop-kpi-interactions.css';
import './track-orders-kpi-count-fix.css';
import './track-orders-kpi-render-state.css';
import './track-orders-kpi-desktop-active.css';
import './global-interaction-contrast.css';
import './layouts/full-height-pages.css';
import './frontier-reference-palette.css';
import './global-button-feedback.css';
import { installGlobalButtonFeedback } from './lib/globalButtonFeedback';
import { installCompactPagination } from './lib/compactPagination';
import './compact-pagination.css';

import { installAdaptiveForeground } from './lib/adaptiveForeground';
import './adaptive-foreground.css';
import './complete-dark-theme.css';
import './light-sidebar-texture.css';
import './global-search-row-hover.css';
import './page-header-grey-contract.css';
import './order-detail-action-footer.css';
import './global-white-form-controls.css';

installChunkLoadRecovery();
installAdaptiveForeground();
installGlobalButtonFeedback();
installCompactPagination();
installGlobalEmptyTables();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider><ChunkLoadRecovery><App /></ChunkLoadRecovery></AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
