import React from "react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  className = "",
  ...props
}) => {
  const baseClasses =
    "inline-flex items-center justify-center font-semibold rounded-lg transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

  const sizeClasses = {
    sm: "h-8 px-3 text-xs gap-1.5",
    md: "h-9 px-4 text-xs gap-2",
    lg: "h-11 px-5 text-sm gap-2.5",
  };

  const variantClasses = {
    primary:
      "bg-primary hover:bg-primary-hover text-primary-foreground shadow-sm focus:ring-ring",
    secondary:
      "bg-secondary hover:bg-accent text-foreground border border-border focus:ring-ring",
    danger:
      "bg-destructive hover:opacity-90 text-destructive-foreground shadow-sm focus:ring-destructive",
    ghost: "bg-transparent hover:bg-secondary text-muted-foreground hover:text-foreground",
    outline:
      "bg-transparent hover:bg-secondary/60 text-foreground border border-border focus:ring-ring",
  };

  return (
    <button
      disabled={disabled || loading}
      className={`${baseClasses} ${sizeClasses[size]} ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {loading ? (
        <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : (
        icon
      )}
      <span>{children}</span>
    </button>
  );
};
