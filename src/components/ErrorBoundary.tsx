import { Component, ErrorInfo, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: "",
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || "অ্যাপ্লিকেশনে একটি ত্রুটি ঘটেছে।",
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Application ErrorBoundary:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl max-w-md w-full p-6 space-y-4 text-center">
            <h1 className="text-lg font-bold text-stone-900">
              সিস্টেমে সাময়িক ত্রুটি হয়েছে
            </h1>
            <p className="text-sm text-stone-600 break-words">
              {this.state.message.includes("Missing or insufficient permissions")
                ? "আপনার অ্যাকাউন্টে এই তথ্য দেখার বা পরিবর্তন করার অনুমতি নেই। অ্যাডমিনের সাথে যোগাযোগ করুন।"
                : "অনুগ্রহ করে পেজটি রিলোড করে আবার চেষ্টা করুন।"}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-rose-800 hover:bg-rose-900 rounded-lg cursor-pointer"
            >
              পুনরায় লোড করুন
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
