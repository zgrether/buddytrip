import { router } from "./trpc";
import { usersRouter } from "./routers/users";
import { tripsRouter } from "./routers/trips";
import { tripMembersRouter } from "./routers/tripMembers";
import { ghostCrewRouter } from "./routers/ghostCrew";
import { invitesRouter } from "./routers/invites";
import { crewPageRouter } from "./routers/crewPage";
import { crewsRouter } from "./routers/crews";
import { peopleRouter } from "./routers/people";
import { homeRouter } from "./routers/home";
import { listsRouter } from "./routers/lists";
import { crewInvitesRouter } from "./routers/crewInvites";
import { organizersRouter } from "./routers/organizers";
import { ideasRouter } from "./routers/ideas";
import { datePollRouter } from "./routers/datePoll";
import { expensesRouter } from "./routers/expenses";
import { messagesRouter } from "./routers/messages";
import { quickInfoTilesRouter } from "./routers/quickInfoTiles";
import { competitionsRouter } from "./routers/competitions";
import { teamsRouter } from "./routers/teams";
import { teamAssignmentsRouter } from "./routers/teamAssignments";
import { recreditsRouter } from "./routers/recredits";
import { logisticsRouter } from "./routers/logistics";
import { scheduleRouter } from "./routers/schedule";
import { golfCoursesRouter } from "./routers/golfCourses";
import { coursesRouter } from "./routers/courses";
import { ideaLodgingRouter } from "./routers/ideaLodging";
import { archivedIdeasRouter } from "./routers/archivedIdeas";
import { feedbackRouter } from "./routers/feedback";
import { newsRouter } from "./routers/news";
import { gamesRouter } from "./routers/games";
import { gameCrewRouter } from "./routers/gameCrew";
import { playRouter } from "./routers/play";
import { scoresRouter } from "./routers/scores";
import { matchesRouter } from "./routers/matches";
import { matchOutcomesRouter } from "./routers/matchOutcomes";
import { skinsOutcomesRouter } from "./routers/skinsOutcomes";
import { playGroupsRouter } from "./routers/playGroups";
import { notificationsRouter } from "./routers/notifications";
import { pickemRouter } from "./routers/pickem";

export const appRouter = router({
  crews: crewsRouter,
  crewPage: crewPageRouter,
  people: peopleRouter,
  home: homeRouter,
  lists: listsRouter,
  crewInvites: crewInvitesRouter,
  organizers: organizersRouter,
  users: usersRouter,
  trips: tripsRouter,
  tripMembers: tripMembersRouter,
  ghostCrew: ghostCrewRouter,
  invites: invitesRouter,
  ideas: ideasRouter,
  datePoll: datePollRouter,
  expenses: expensesRouter,
  messages: messagesRouter,
  quickInfoTiles: quickInfoTilesRouter,
  competitions: competitionsRouter,
  teams: teamsRouter,
  teamAssignments: teamAssignmentsRouter,
  recredits: recreditsRouter,
  logistics: logisticsRouter,
  schedule: scheduleRouter,
  golfCourses: golfCoursesRouter,
  courses: coursesRouter,
  ideaLodging: ideaLodgingRouter,
  archivedIdeas: archivedIdeasRouter,
  feedback: feedbackRouter,
  news: newsRouter,
  games: gamesRouter,
  play: playRouter,
  gameCrew: gameCrewRouter,
  pickem: pickemRouter,
  scores: scoresRouter,
  matches: matchesRouter,
  matchOutcomes: matchOutcomesRouter,
  skinsOutcomes: skinsOutcomesRouter,
  playGroups: playGroupsRouter,
  notifications: notificationsRouter,
});

export type AppRouter = typeof appRouter;
