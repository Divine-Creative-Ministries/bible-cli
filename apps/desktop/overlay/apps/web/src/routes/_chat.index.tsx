/** No talk is open: the room has the whole window. */
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_chat/')({ component: () => null });
