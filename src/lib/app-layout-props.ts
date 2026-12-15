import type { AppUserContext } from "./app-user-context";
import { isTeamContextExemptPath } from "./team-context";

export interface AppLayoutTeamProps {
	activeTeamId?: string;
	activeTeamName?: string;
	accessibleTeams: { id: string; name: string }[];
	needsTeamSelection: boolean;
	teamContextRequired: boolean;
	currentRoleName?: string;
}

export function teamPropsFromContext(
	ctx: AppUserContext,
	pathname: string,
): AppLayoutTeamProps {
	const exempt = isTeamContextExemptPath(pathname);
	return {
		activeTeamId: ctx.activeTeamId,
		activeTeamName: ctx.activeTeamName,
		accessibleTeams: ctx.accessibleTeams ?? [],
		needsTeamSelection: ctx.needsTeamSelection ?? false,
		teamContextRequired: !exempt && Boolean(ctx.orgId),
		currentRoleName: ctx.currentRoleName,
	};
}
