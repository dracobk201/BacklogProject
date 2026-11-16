import { createFileRoute } from '@tanstack/react-router';
import ImportsPage from '../features/auth/pages/ImportsPage';

export const Route = createFileRoute('/_authenticated/games/import')({
    component: ImportsPage
});
