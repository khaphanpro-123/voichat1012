"use client";
import { ReactNode, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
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
import { useRuntimePolicy } from "@/lib/useRuntimePolicy";

interface DashboardLayoutProps {
  children: ReactNode;
  userLevel?: string;
}

const navItems = [
  { href: "/dashboard-new", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/dashboard-new/chat", label: "Luyện hội thoại", icon: MessageCircle },
  { href: "/dashboard-new/ai-chat", label: "Trợ lý AI", icon: Bot },
  { href: "/dashboard-new/pronunciation", label: "Luyện phát âm", icon: Mic2 },
  { href: "/dashboard-new/writing-practice", label: "Luyện viết", icon: PenLine },
  { href: "/dashboard-new/listening", label: "Luyện nghe", icon: Headphones },
  { href: "/dashboard-new/image-learning", label: "Học qua hình ảnh", icon: Camera },
  { href: "/dashboard-new/documents-simple", label: "Tài liệu học tập", icon: FileText },
  { href: "/dashboard-new/vocabulary", label: "Kho từ vựng", icon: BookOpen },
  { href: "/dashboard-new/teaching-review", label: "Ôn từ dạy học", icon: Brain },
  { href: "/dashboard-new/survey", label: "Khảo sát học tập", icon: ClipboardList },
  { href: "/dashboard-new/ablation-study", label: "Mô phỏng phân tích", icon: FlaskConical },
  { href: "/dashboard-new/dart-lab", label: "Mô phỏng DART/CARTS", icon: Brain },
  { href: "/settings", label: "Cài đặt", icon: Settings },
];

export default function DashboardLayout({ children, userLevel = "Beginner" }: DashboardLayoutProps) {
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileSidebarRef = useRef<HTMLElement>(null);
  const logoutDialogRef = useRef<HTMLDivElement>(null);
  const cancelLogoutRef = useRef<HTMLButtonElement>(null);
  const logoutReturnFocusRef = useRef<HTMLElement | null>(null);
  const logoutFromMobileRef = useRef(false);
  const reduceMotion = useReducedMotion();
  const pathname = usePathname();
  const { paidAiDisabled } = useRuntimePolicy();
  const { data: session } = useSession();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [level, setLevel] = useState(userLevel);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isLargeScreen, setIsLargeScreen] = useState(true);

  const trapFocus = (event: KeyboardEvent, container: HTMLElement | null) => {
    if (event.key !== "Tab" || !container) return;
    const focusable = Array.from(container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => element.getClientRects().length > 0);
    if (!focusable.length) { event.preventDefault(); container.focus(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  };

  const closeMobileMenu = () => {
    setIsSidebarOpen(false);
    requestAnimationFrame(() => menuButtonRef.current?.focus());
  };
  const paidAiNav = new Set(["/dashboard-new/chat", "/dashboard-new/ai-chat", "/dashboard-new/pronunciation",
    "/dashboard-new/writing-practice", "/dashboard-new/listening", "/dashboard-new/image-learning",
    "/dashboard-new/documents-simple", "/dashboard-new/ablation-study"]);
  const policyNavItems = paidAiDisabled ? navItems.filter((item) => !paidAiNav.has(item.href)) : navItems;
  const isTeachingRealm = pathname === "/dashboard-new/teaching-review";
  const visibleNavItems = isTeachingRealm
    ? policyNavItems.filter((item) => ["/dashboard-new", "/dashboard-new/vocabulary", "/dashboard-new/teaching-review", "/settings"].includes(item.href))
    : policyNavItems;

  useEffect(() => {
    if (!isSidebarOpen || isLargeScreen || showLogoutModal) return;
    mobileSidebarRef.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMobileMenu();
      }
      trapFocus(event, mobileSidebarRef.current);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [isSidebarOpen, isLargeScreen, showLogoutModal]);

  useEffect(() => {
    if (!showLogoutModal) return;
    cancelLogoutRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelLogout();
      trapFocus(event, logoutDialogRef.current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showLogoutModal]);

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
      const large = window.innerWidth >= 1024;
      setIsLargeScreen(large);
      if (large) setIsSidebarOpen(false);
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
    logoutFromMobileRef.current = isSidebarOpen && !isLargeScreen;
    logoutReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (logoutFromMobileRef.current) setIsSidebarOpen(false);
    setShowLogoutModal(true);
  };

  const confirmLogout = () => {
    signOut({ callbackUrl: "/auth/login" });
  };

  const cancelLogout = () => {
    setShowLogoutModal(false);
    requestAnimationFrame(() => {
      if (logoutFromMobileRef.current) menuButtonRef.current?.focus();
      else logoutReturnFocusRef.current?.focus();
      logoutFromMobileRef.current = false;
    });
  };

  return (
    <div className="vt-shell flex h-screen h-dvh">
      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {showLogoutModal && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm"
            onClick={cancelLogout}
          >
            <motion.div
              ref={logoutDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="vt-logout-title"
              aria-describedby="vt-logout-description"
              tabIndex={-1}
              initial={reduceMotion ? false : { scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={reduceMotion ? undefined : { scale: 0.9, opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl p-6 mx-4 max-w-sm w-full"
            >
              <div className="flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mb-4">
                  <AlertTriangle className="w-8 h-8 text-orange-500" />
                </div>
                <h3 id="vt-logout-title" className="text-xl font-bold text-gray-900 mb-2">Xác nhận đăng xuất</h3>
                <p id="vt-logout-description" className="text-gray-600 mb-6">
                  Phiên học hiện tại sẽ kết thúc. Bạn có chắc muốn đăng xuất?
                </p>
                <div className="flex gap-3 w-full">
                  <button
                    ref={cancelLogoutRef}
                    type="button"
                    onClick={cancelLogout}
                    className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition"
                  >
                    Quay lại
                  </button>
                  <button
                    type="button"
                    onClick={confirmLogout}
                    className="flex-1 px-4 py-3 bg-red-500 text-white font-medium rounded-xl hover:bg-red-600 transition"
                  >
                    Đăng xuất
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Menu Button */}
      <button
        ref={menuButtonRef}
        type="button"
        aria-label={isSidebarOpen ? "Đóng menu học tập" : "Mở menu học tập"}
        aria-expanded={isSidebarOpen}
        aria-controls="vt-mobile-sidebar"
        inert={showLogoutModal || (isSidebarOpen && !isLargeScreen)}
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="lg:hidden fixed top-3 left-3 z-50 flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[#d9e3ee] bg-white text-[#14243f] shadow-sm"
      >
        {isSidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
      </button>

      {/* Sidebar */}
      {isLargeScreen ? (
        <aside inert={showLogoutModal} className="hidden w-64 flex-col border-r border-[#d9e3ee] bg-white lg:flex lg:h-full">
          <SidebarContent
            level={level}
            navItems={visibleNavItems}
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
      ) : isSidebarOpen ? (
        <aside ref={mobileSidebarRef} id="vt-mobile-sidebar" role="dialog" aria-modal="true" aria-label="Menu học tập" tabIndex={-1} className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#d9e3ee] bg-white lg:hidden">
          <div className="flex justify-end border-b border-[#d9e3ee] px-3 py-2">
            <button type="button" onClick={closeMobileMenu} className="flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-[#304a84]">
              <X size={18} aria-hidden="true" /> Đóng menu
            </button>
          </div>
          <SidebarContent
            level={level}
            navItems={visibleNavItems}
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
        </aside>
      ) : <div id="vt-mobile-sidebar" hidden />}

      {/* Overlay for mobile */}
      <AnimatePresence>
        {isSidebarOpen && !isLargeScreen && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-30"
            onClick={closeMobileMenu}
          />
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main inert={showLogoutModal || (isSidebarOpen && !isLargeScreen)} className="min-w-0 flex-1 overflow-y-auto pt-16 lg:pt-0">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: 10 }}
          transition={{ duration: reduceMotion ? 0 : 0.3 }}
        >
          {children}
        </motion.div>
      </main>

      {/* Notification Panel */}
      <div inert={showLogoutModal || (isSidebarOpen && !isLargeScreen)}>
        <NotificationPanel
          isOpen={showNotifications}
          onClose={() => setShowNotifications(false)}
          onNotificationRead={() => setUnreadCount((prev) => Math.max(0, prev - 1))}
        />
      </div>

      {/* Floating AI Chat */}
      {!paidAiDisabled && !isTeachingRealm && <div inert={showLogoutModal || (isSidebarOpen && !isLargeScreen)}><FloatingAiChat /></div>}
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
  const reduceMotion = useReducedMotion();
  return (
    <>
      {/* Logo */}
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.2 }}
        className="p-6 border-b border-gray-200"
      >
        <Link href="/dashboard-new" className="flex min-h-11 items-center gap-3 rounded-lg">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#304a84] text-white"><BookOpen size={20} aria-hidden="true" /></div>
          <div>
            <h1 className="text-xl font-bold text-[#14243f]">VietTalk</h1>
            <p className="text-xs text-[#52647b]">Trình độ: {level}</p>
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
              initial={reduceMotion ? false : { opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
            >
              <Link
                href={item.href}
                onClick={onNavClick}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-4 py-3 transition-colors ${
                  isActive
                    ? "bg-[#304a84] text-white"
                    : "text-[#263b57] hover:bg-[#edf4fb]"
                }`}
              >
                <motion.div
                  whileHover={reduceMotion ? undefined : { scale: 1.1 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.95 }}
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
          initial={reduceMotion ? false : { opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
          onClick={() => setShowNotifications(!showNotifications)}
          className="relative flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-3 text-[#263b57] transition-colors hover:bg-[#edf4fb]"
        >
          <Bell className="w-5 h-5" />
          <span className="font-medium">Thông báo</span>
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
              initial={reduceMotion ? false : { opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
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
                <span className="font-medium">Quản trị</span>
              </Link>
            </motion.div>
          </>
        )}
      </nav>

      {/* User Info */}
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.2 }}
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
          whileHover={reduceMotion ? undefined : { scale: 1.02 }}
          whileTap={reduceMotion ? undefined : { scale: 0.98 }}
          onClick={handleLogout}
          className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm text-[#52647b] transition hover:bg-red-50 hover:text-red-700"
        >
          <LogOut className="w-4 h-4" />
          <span>Đăng xuất</span>
        </motion.button>
      </motion.div>
    </>
  );
}
