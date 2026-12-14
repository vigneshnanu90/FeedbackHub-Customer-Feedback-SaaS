import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { LoadingState } from './components/common/LoadingState';
import { AppLayout } from './components/layout/AppLayout';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const OAuthCallbackPage = lazy(() => import('./pages/OAuthCallbackPage'));
const PublicFormPage = lazy(() => import('./pages/PublicFormPage'));
const ThankYouPage = lazy(() => import('./pages/ThankYouPage'));
const QrPosterPage = lazy(() => import('./pages/QrPosterPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const FormsListPage = lazy(() => import('./pages/FormsListPage'));
const FormBuilderPage = lazy(() => import('./pages/FormBuilderPage'));
const FormOverviewPage = lazy(() => import('./pages/FormOverviewPage'));
const ResponsesInboxPage = lazy(() => import('./pages/ResponsesInboxPage'));
const ResponseDetailPage = lazy(() => import('./pages/ResponseDetailPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

export default function App() {
  return (
    <Suspense fallback={<LoadingState fullScreen />}>
      <Routes>
        {/* Public, no shell */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/auth/callback" element={<OAuthCallbackPage />} />
        <Route path="/f/:slug" element={<PublicFormPage />} />
        <Route path="/f/:slug/thanks" element={<ThankYouPage />} />

        <Route element={<ProtectedRoute />}>
          {/* Protected, printable, no shell */}
          <Route path="/forms/:formId/poster" element={<QrPosterPage />} />

          {/* Protected, inside the app shell */}
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/forms" element={<FormsListPage />} />
            <Route path="/forms/new" element={<FormBuilderPage />} />
            <Route path="/forms/:formId" element={<FormOverviewPage />} />
            <Route path="/forms/:formId/edit" element={<FormBuilderPage />} />
            <Route path="/forms/:formId/responses" element={<ResponsesInboxPage />} />
            <Route path="/responses/:responseId" element={<ResponseDetailPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
