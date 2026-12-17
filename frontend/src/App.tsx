import { Route, Routes } from 'react-router-dom';
import { EmptyState } from './components/feedback';
import { Layout, RequireAuth, StaffLayout } from './components/Layout';
import { LoginPage, RegisterPage } from './pages/guest/AuthPages';
import { HomePage } from './pages/guest/HomePage';
import { MyReservationsPage } from './pages/guest/MyReservationsPage';
import { RoomDetailsPage } from './pages/guest/RoomDetailsPage';
import { SearchPage } from './pages/guest/SearchPage';
import { DashboardPage } from './pages/staff/DashboardPage';
import { FrontDeskPage } from './pages/staff/FrontDeskPage';
import { ReservationManagementPage } from './pages/staff/ReservationManagementPage';
import { RoomManagementPage } from './pages/staff/RoomManagementPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="rooms/:id" element={<RoomDetailsPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />

        <Route element={<RequireAuth />}>
          <Route path="my-reservations" element={<MyReservationsPage />} />
        </Route>

        <Route path="staff" element={<RequireAuth staff />}>
          <Route element={<StaffLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="front-desk" element={<FrontDeskPage />} />
            <Route path="reservations" element={<ReservationManagementPage />} />
            <Route path="rooms" element={<RoomManagementPage />} />
          </Route>
        </Route>

        <Route path="*" element={<EmptyState title="Page not found" />} />
      </Route>
    </Routes>
  );
}
