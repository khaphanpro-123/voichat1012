"use client";
import { ReactNode, useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  MessageCircle,
  Settings,
  Menu,
  X,
  LogOut,
  BookOpen,
  FileText,
  AlertTriangle,
  ClipboardList,
  Camera,
  Shield,
  Bell,
  FlaskConical,
  Bot,
  Headphones,
  Mic2,
  PenLine,
  Brain,
} from "lucide-react";
import NotificationPanel from "./NotificationPanel";
import FloatingAiChat from "./FloatingAiChat";

interface DashboardLayoutProps {
  children: ReactNode;
  userLevel?: string;
}

const navItems = [
  { href: "/dashboard-new", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard-new/chat", label: "Voice Chat", icon: MessageCircle },
  { href: "/dashboard-new/ai-chat", label: "AI Assistant", icon: Bot },
  { href: "/dashboard-new/pronunciation", label: "Pronunciation", icon: Mic2 },
  { href: "/dashboard-new/writing-practice", label: "Writing Practice", icon: PenLine },
  { href: "/dashboard-new/listening", label: "Listening", icon: Headphones },
  { href: "/dashboard-new/image-learning", label: "Image Learning", icon: Camera },
  { href: "/dashboard-new/documents-simple", label: "Upload Document", icon: FileText },
  { href: "/dashboard-new/vocabulary", label: "Vocabulary", icon: BookOpen },
  { href: "/dashboard-new/teaching-review", label: "Ôn từ dạy học", icon: Brain },
  { href: "/dashboard-new/survey", label: "Learning Survey", icon: ClipboardList },
  { href: "/dashboard-new/ablation-study", label: "Ablation Study", icon: FlaskConical },
  { href: "/dashboard-new/dart-lab", label: "DART/CARTS Lab", icon: Brain },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function DashboardLayout({ children, userLevel = "Beginner" }: DashboardLayoutProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [level, setLevel] = useState(userLevel);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isLargeScreen, setIsLargeScreen] = useState(true);

  useEffect(() => {
    const loadProgress = async () => {
      if (session?.user) {
        const userId = (session.user as any).id;
        if (userId) {
          try {
            const res = await fetch(`/api/user-progress?userId=${userId}`);
            const data = await res.json();
            if (data.success && data.progress) {
              setLevel(data.progress.level || "Beginner");
            }
          } catch (error) {
            console.error("Load progress error:", error);
          }
        }
      }
    };
    loadProgress();
  }, [session]);

  useEffect(() => {
    const handleResize = () => {
      setIsLargeScreen(window.innerWidth >= 1024);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const checkAdmin = async () => {
      if (session?.user?.email) {
        try {
          const res = await fetch("/api/users/me");
          
          if (res.status === 401) {
            return;
          }
          
          if (!res.ok) {
            return;
          }
          
          const data = await res.json();
          if (data.success && data.user.role === "admin") {
            setIsAdmin(true);
          }
        } catch (error) {
          // Silently ignore errors
        }
      }
    };
    checkAdmin();
  }, [session]);

  useEffect(() => {
    const loadNotifications = async () => {
      try {
        const res = await fetch("/api/notifications");
        const data = await res.json();
        if (data.success) {
          const unread = data.notifications.filter((n: any) => !n.isRead).length;
          setUnreadCount(unread);
        }
      } catch (error) {
        console.error("Load notifications error:", error);
      }
    };
    if (session?.user) {
      loadNotifications();
      const interval = setInterval(loadNotifications, 30000);
      return () => clearInterval(interval);
    }
  }, [session]);

  const userName = session?.user?.name || session?.user?.email?.split("@")[0] || "User";
  const userInitial = userName.charAt(0).toUpperCase();
  const userAvatar = session?.user?.image;

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const confirmLogout = () => {
    signOut({ callbackUrl: "/auth/login" });
  };

  const cancelLogout = () => {
    setShowLogoutModal(false);
  };

  return (
    <div className="flex h-screen bg-amber-50">
      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {showLogoutModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm"
            onClick={cancelLogout}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl p-6 mx-4 max-w-sm w-full"
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mb-4">
                  <AlertTriangle className="w-8 h-8 text-orange-500" />
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">Confirm logout</h3>
                <p className="text-gray-600 mb-6">
                  Your learning session will end. Are you sure you want to log out?
                </p>
                <div className="flex gap-3 w-full">
                  <button
                    onClick={cancelLogout}
                    className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition"
                  >
                    Go back
                  </button>
                  <button
                    onClick={confirmLogout}
                    className="flex-1 px-4 py-3 bg-red-500 text-white font-medium rounded-xl hover:bg-red-600 transition"
                  >
                    Log out
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Menu Button */}
      <button
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-white rounded-lg shadow-lg hover:shadow-xl active:scale-95 transition border border-gray-200"
      >
        {isSidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
      </button>

      {/* Sidebar */}
      {isLargeScreen ? (
        <aside className="w-64 bg-white border-r border-gray-200 flex flex-col h-full">
          <SidebarContent
            level={level}
            navItems={navItems}
            pathname={pathname}
            isAdmin={isAdmin}
            unreadCount={unreadCount}
            showNotifications={showNotifications}
            setShowNotifications={setShowNotifications}
            userName={userName}
            userInitial={userInitial}
            userAvatar={userAvatar}
            handleLogout={handleLogout}
          />
        </aside>
      ) : (
        <motion.aside
          initial={false}
          animate={{ x: isSidebarOpen ? 0 : -256 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-gray-200 flex flex-col"
        >
          <SidebarContent
            level={level}
            navItems={navItems}
            pathname={pathname}
            isAdmin={isAdmin}
            unreadCount={unreadCount}
            showNotifications={showNotifications}
            setShowNotifications={setShowNotifications}
            userName={userName}
            userInitial={userInitial}
            userAvatar={userAvatar}
            handleLogout={handleLogout}
            onNavClick={() => setIsSidebarOpen(false)}
          />
        </motion.aside>
      )}

      {/* Overlay for mobile */}
      <AnimatePresence>
        {isSidebarOpen && !isLargeScreen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-30"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: 0.3 }}
        >
          {children}
        </motion.div>
      </main>

      {/* Notification Panel */}
      <NotificationPanel
        isOpen={showNotifications}
        onClose={() => setShowNotifications(false)}
        onNotificationRead={() => setUnreadCount((prev) => Math.max(0, prev - 1))}
      />

      {/* Floating AI Chat */}
      <FloatingAiChat />
    </div>
  );
}

interface SidebarContentProps {
  level: string;
  navItems: typeof navItems;
  pathname: string;
  isAdmin: boolean;
  unreadCount: number;
  showNotifications: boolean;
  setShowNotifications: (show: boolean) => void;
  userName: string;
  userInitial: string;
  userAvatar?: string | null;
  handleLogout: () => void;
  onNavClick?: () => void;
}

function SidebarContent({
  level,
  navItems,
  pathname,
  isAdmin,
  unreadCount,
  showNotifications,
  setShowNotifications,
  userName,
  userInitial,
  userAvatar,
  handleLogout,
  onNavClick,
}: SidebarContentProps) {
  return (
    <>
      {/* Logo */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="p-6 border-b border-gray-200"
      >
        <Link href="/dashboard-new" className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center">
            <span className="text-2xl"></span>
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">EnglishPal</h1>
            <p className="text-xs text-gray-500">Level: {level}</p>
          </div>
        </Link>
      </motion.div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
        {navItems.map((item, index) => {
          const isActive = pathname === item.href || 
            (item.href !== "/dashboard-new" && pathname?.startsWith(item.href));
          return (
            <motion.div
              key={item.href}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Link
                href={item.href}
                onClick={onNavClick}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                  isActive
                    ? "bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-lg"
                    : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                <motion.div
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <item.icon className="w-5 h-5" />
                </motion.div>
                <span className="font-medium">{item.label}</span>
              </Link>
            </motion.div>
          );
        })}

        {/* Notifications Button */}
        <motion.button
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => setShowNotifications(!showNotifications)}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-gray-700 hover:bg-gray-100 relative"
        >
          <Bell className="w-5 h-5" />
          <span className="font-medium">Notifications</span>
          {unreadCount > 0 && (
            <span className="absolute right-4 top-1/2 -translate-y-1/2 w-6 h-6 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
              {unreadCount}
            </span>
          )}
        </motion.button>

        {/* Admin Section */}
        {isAdmin && (
          <>
            <div className="my-4 border-t border-gray-200" />
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Link
                href="/admin"
                onClick={onNavClick}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                  pathname?.startsWith("/admin")
                    ? "bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg"
                    : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                <Shield className="w-5 h-5" />
                <span className="font-medium">Admin</span>
              </Link>
            </motion.div>
          </>
        )}
      </nav>

      {/* User Info */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="p-4 border-t border-gray-200"
      >
        <div className="flex items-center gap-3 p-3 bg-gradient-to-r from-teal-50 to-emerald-50 rounded-xl">
          {userAvatar ? (
            <img src={userAvatar} alt={userName} className="w-10 h-10 rounded-full object-cover" />
          ) : (
            <div className="w-10 h-10 bg-gradient-to-br from-teal-400 to-emerald-500 rounded-full flex items-center justify-center text-white font-bold">
              {userInitial}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate">{userName}</p>
            <p className="text-xs text-gray-600">{level}</p>
          </div>
        </div>
        
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleLogout}
          className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2 text-sm text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
        >
          <LogOut className="w-4 h-4" />
          <span>Log out</span>
        </motion.button>
      </motion.div>
    </>
  );
}
