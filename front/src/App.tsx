import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout, SaeLayout, StudentLayout, TeacherLayout } from './components/layout/Layouts';
import Espace from './pages/Espace';
import SaeAccueil from './pages/sae/SaeAccueil';
import SaeEdition from './pages/sae/SaeEdition';
import SaeEquipe from './pages/sae/SaeEquipe';
import SaeSuivi from './pages/sae/SaeSuivi';
import Comptes from './pages/admin/Comptes';
import Contenus from './pages/admin/Contenus';
import Promotions from './pages/admin/Promotions';
import Referentiel from './pages/admin/Referentiel';
import ArenaGenerator from './arena/ArenaGenerator';
import ArenaHost from './arena/ArenaHost';
import ArenaJoin from './arena/ArenaJoin';
import ArenaLauncher from './arena/ArenaLauncher';
import ArenaPhoto from './arena/ArenaPhoto';
import ArenaPlay from './arena/ArenaPlay';
import Assistant from './pages/Assistant';
import Classement from './pages/Classement';
import ArbreCompetences from './pages/Competences';
import Connexion from './pages/Connexion';
import Calendrier from './pages/Calendrier';
import Forum from './pages/forum/Forum';
import ForumNouveau from './pages/forum/ForumNouveau';
import ForumSujet from './pages/forum/ForumSujet';
import PointsFaibles from './pages/PointsFaibles';
import ExamensPrevus from './pages/teacher/ExamensPrevus';
import Cours from './pages/Cours';
import Dashboard from './pages/Dashboard';
import DefiDetail from './pages/DefiDetail';
import Defis from './pages/Defis';
import DuelLive from './pages/DuelLive';
import Duels from './pages/Duels';
import Examen, { ExamenCode } from './pages/Examen';
import MotDePasse from './pages/MotDePasse';
import MotDePasseOublie from './pages/MotDePasseOublie';
import Parametres from './pages/Parametres';
import Personnage from './pages/Personnage';
import Profil from './pages/Profil';
import Quiz from './pages/Quiz';
import Succes from './pages/Succes';
import Aide from './pages/teacher/Aide';
import Competences from './pages/teacher/Competences';
import CoursEnseignant from './pages/teacher/CoursEnseignant';
import CreerDefi from './pages/teacher/CreerDefi';
import Examens from './pages/teacher/Examens';
import ExamenRejeu from './pages/teacher/ExamenRejeu';
import ExamenSuivi from './pages/teacher/ExamenSuivi';
import MesPromos from './pages/teacher/MesPromos';

export default function App() {
  return (
    <Routes>
      <Route path="/connexion" element={<Connexion />} />
      <Route path="/mot-de-passe-oublie" element={<MotDePasseOublie />} />
      {/* Examen surveillé : page à part, sans le menu du site */}
      <Route path="/espace" element={<Espace />} />
      <Route path="/examen" element={<ExamenCode />} />
      <Route path="/examen/:code" element={<Examen />} />

      <Route element={<StudentLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="defis" element={<Defis />} />
        <Route path="defis/:id" element={<DefiDetail />} />
        <Route path="classement" element={<Classement />} />
        <Route path="duels" element={<Duels />} />
        <Route path="duels/:id" element={<DuelLive />} />
        <Route path="cours" element={<Cours />} />
        <Route path="calendrier" element={<Calendrier />} />
        <Route path="points-faibles" element={<PointsFaibles />} />
        <Route path="forum" element={<Forum />} />
        <Route path="forum/nouveau" element={<ForumNouveau />} />
        <Route path="forum/:id" element={<ForumSujet />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="quiz" element={<Quiz />} />
        <Route path="arene" element={<ArenaJoin />} />
        <Route path="arene/:code" element={<ArenaPlay />} />
        <Route path="competences" element={<ArbreCompetences />} />
        <Route path="profil" element={<Profil />} />
        <Route path="personnage" element={<Personnage />} />
        <Route path="succes" element={<Succes />} />
        <Route path="parametres" element={<Parametres />} />
        <Route path="parametres/mot-de-passe" element={<MotDePasse />} />
      </Route>

      <Route path="enseignant" element={<TeacherLayout />}>
        <Route index element={<MesPromos />} />
        <Route path="challenges" element={<CreerDefi />} />
        <Route path="arene" element={<ArenaLauncher />} />
        <Route path="arene/generer" element={<ArenaGenerator />} />
        <Route path="arene/photo" element={<ArenaPhoto />} />
        <Route path="arene/:code" element={<ArenaHost />} />
        <Route path="cours" element={<CoursEnseignant />} />
        <Route path="examens" element={<Examens />} />
        <Route path="examens/:code" element={<ExamenSuivi />} />
        <Route path="calendrier" element={<ExamensPrevus />} />
        <Route path="forum" element={<Forum />} />
        <Route path="forum/nouveau" element={<ForumNouveau />} />
        <Route path="forum/:id" element={<ForumSujet />} />
        <Route path="examens/:code/rejeu/:userId" element={<ExamenRejeu />} />
        <Route path="competences" element={<Competences />} />
        <Route path="aide" element={<Aide />} />
        <Route path="parametres" element={<Parametres />} />
        <Route path="parametres/mot-de-passe" element={<MotDePasse />} />
      </Route>

      <Route path="sae" element={<SaeLayout />}>
        <Route index element={<SaeAccueil />} />
        <Route path="nouvelle" element={<SaeEdition />} />
        <Route path="equipe/:id" element={<SaeEquipe />} />
        <Route path=":id" element={<SaeSuivi />} />
        <Route path=":id/modifier" element={<SaeEdition />} />
      </Route>

      <Route path="admin" element={<AdminLayout />}>
        <Route index element={<Comptes />} />
        <Route path="promotions" element={<Promotions />} />
        <Route path="contenus" element={<Contenus />} />
        <Route path="referentiel" element={<Referentiel />} />
        <Route path="calendrier" element={<ExamensPrevus />} />
        <Route path="forum" element={<Forum />} />
        <Route path="forum/nouveau" element={<ForumNouveau />} />
        <Route path="forum/:id" element={<ForumSujet />} />
        <Route path="parametres" element={<Parametres />} />
        <Route path="parametres/mot-de-passe" element={<MotDePasse />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
