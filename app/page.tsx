import { S3Manager } from "@/components/s3-manager";

/**
 * Home Page Component
 * Entry point for the S3 Asset Manager application
 * Renders the main S3Manager component which handles all functionality
 */
export default function Home() {
  return (
    <div className="classic-desktop">
      <header className="classic-menu-bar">
        <span className="classic-disk" aria-hidden="true" />
        <h1>S3 Asset Manager</h1>
      </header>
      <S3Manager />
    </div>
  );
}
